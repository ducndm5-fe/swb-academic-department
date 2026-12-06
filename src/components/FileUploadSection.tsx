import React, { useState, useEffect } from 'react';
import {
  UploadCloud,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Layers,
  Users,
  GraduationCap,
  BookOpen,
  RefreshCw,
  Database,
  Calendar,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { buildDatasetFromWorkbooks, loadDefaultExcelDataset } from '../utils/excelLoader';
import { extractCsvsFromZip, buildDataset } from '../utils/zipLoader';
import {
  getAvailableTermsFromSupabase,
  AvailableTermOption,
  TermKey,
} from '../utils/supabaseLoader';
import { formatSemester } from '../utils/formatSemester';
import { isSupabaseConfigured } from '../lib/supabase';
import { DatasetState } from '../types';
import { Button, StatusBadge } from './ui';

interface FileUploadSectionProps {
  dataset: DatasetState;
  onDatasetLoaded: (newDataset: DatasetState) => void;
  isExpanded: boolean;
  setIsExpanded: (expanded: boolean) => void;
  onReloadFromSupabase?: (term?: TermKey) => Promise<void>;
  isSupabaseLoading?: boolean;
}

export const FileUploadSection: React.FC<FileUploadSectionProps> = ({
  dataset,
  onDatasetLoaded,
  isExpanded,
  setIsExpanded,
  onReloadFromSupabase,
  isSupabaseLoading = false,
}) => {
  const [file1, setFile1] = useState<File | null>(null); // course_sequence_mapping.xlsx
  const [file2, setFile2] = useState<File | null>(null); // Tong_Hop_Lop_....xlsx
  const [isProcessing, setIsProcessing] = useState(false);
  const [processError, setProcessError] = useState<string | null>(null);

  // Available terms from Supabase
  const [availableTerms, setAvailableTerms] = useState<AvailableTermOption[]>([]);
  const [selectedTermKey, setSelectedTermKey] = useState<string>('');

  const isConfigured = isSupabaseConfigured();
  const isSupabaseSource = dataset.currentTermInfo?.fileName?.startsWith('Supabase');

  useEffect(() => {
    if (isConfigured) {
      getAvailableTermsFromSupabase().then((terms) => {
        setAvailableTerms(terms);
        if (terms.length > 0) {
          const first = terms[0];
          setSelectedTermKey(`${first.semester}_${first.year}_${first.half || ''}`);
        }
      });
    }
  }, [isConfigured]);

  const handleTermChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    setSelectedTermKey(val);
    if (!val || !onReloadFromSupabase) return;

    const matched = availableTerms.find(
      (t) => `${t.semester}_${t.year}_${t.half || ''}` === val
    );
    if (matched) {
      onReloadFromSupabase({
        semester: matched.semester,
        year: matched.year,
        half: matched.half,
      });
    }
  };

  const handleManualReloadSupabase = () => {
    if (!onReloadFromSupabase) return;
    const matched = availableTerms.find(
      (t) => `${t.semester}_${t.year}_${t.half || ''}` === selectedTermKey
    );
    onReloadFromSupabase(
      matched
        ? { semester: matched.semester, year: matched.year, half: matched.half }
        : undefined
    );
  };

  // Load sample Excel dataset
  const handleLoadSample = async () => {
    setIsProcessing(true);
    setProcessError(null);
    try {
      const data = await loadDefaultExcelDataset();
      if (!data.isLoaded && data.errorMessages.length > 0) {
        setProcessError(data.errorMessages.join('; '));
      } else {
        onDatasetLoaded(data);
        setIsExpanded(false);
      }
    } catch (err: any) {
      setProcessError(err.message || 'Lỗi khi tải dữ liệu mẫu Excel');
    } finally {
      setIsProcessing(false);
    }
  };

  // Process user uploaded Excel files (.xlsx / .xls or .zip)
  const handleProcessUploadedFiles = async () => {
    if (!file1 || !file2) {
      setProcessError(
        'Vui lòng chọn cả 2 file Excel (File 1: course_sequence_mapping.xlsx và File 2: Tong_Hop_Lop_....xlsx)'
      );
      return;
    }

    setIsProcessing(true);
    setProcessError(null);

    try {
      const isFile1Zip = file1.name.toLowerCase().endsWith('.zip');
      const isFile2Zip = file2.name.toLowerCase().endsWith('.zip');

      if (isFile1Zip || isFile2Zip) {
        const [buf1, buf2] = await Promise.all([file1.arrayBuffer(), file2.arrayBuffer()]);
        const [files1, files2] = await Promise.all([
          extractCsvsFromZip(buf1),
          extractCsvsFromZip(buf2),
        ]);
        const newDataset = buildDataset(files1, files2, false);
        if (newDataset.errorMessages.length > 0) {
          setProcessError(newDataset.errorMessages.join('; '));
        } else {
          onDatasetLoaded(newDataset);
          setIsExpanded(false);
        }
      } else {
        const [buf1, buf2] = await Promise.all([file1.arrayBuffer(), file2.arrayBuffer()]);
        const wb1 = XLSX.read(buf1, { type: 'array' });
        const wb2 = XLSX.read(buf2, { type: 'array' });

        let wbSeq = wb1;
        let wbTongHop = wb2;
        let fileTongHopName = file2.name;

        const wb1HasSubjList = wb1.SheetNames.some((n) => n.toLowerCase().includes('subj'));
        const wb2HasSubjList = wb2.SheetNames.some((n) => n.toLowerCase().includes('subj'));

        if (!wb1HasSubjList && wb2HasSubjList) {
          wbSeq = wb2;
          wbTongHop = wb1;
          fileTongHopName = file1.name;
        }

        const newDataset = buildDatasetFromWorkbooks(wbSeq, wbTongHop, false, fileTongHopName);
        if (newDataset.errorMessages.length > 0) {
          setProcessError(newDataset.errorMessages.join('; '));
        } else {
          onDatasetLoaded(newDataset);
          setIsExpanded(false);
        }
      }
    } catch (err: any) {
      setProcessError(`Lỗi đọc file Excel: ${err.message || String(err)}`);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="bg-surface border-b border-border-hairline">
      <div className="max-w-[1720px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-3.5">
        {/* Collapsible toggle bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-[var(--radius-md)] border flex items-center justify-center font-bold ${
                isSupabaseSource
                  ? 'bg-status-completed-bg border-status-completed-border text-status-completed'
                  : 'bg-status-warning-bg border-status-warning-border text-status-warning'
              }`}
            >
              <Database className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-ink-primary">
                  Nguồn dữ liệu học vụ
                </h2>
                {isSupabaseSource ? (
                  <StatusBadge
                    variant="completed"
                    icon={<CheckCircle2 className="w-3 h-3" />}
                  >
                    Supabase DB ({dataset.studentCount} SV)
                  </StatusBadge>
                ) : (
                  <StatusBadge variant="warning">
                    File mẫu/dự phòng ({dataset.studentCount} SV)
                  </StatusBadge>
                )}
              </div>
              <p className="text-xs text-ink-muted">
                Kỳ đang xem:{' '}
                <strong className="text-ink-primary">
                  {formatSemester(dataset.currentTermInfo?.seasonYear || dataset.currentTermInfo?.termCode || 'Fall2026')}
                </strong>
                {dataset.currentTermInfo?.fileName && (
                  <span className="ml-2 text-ink-muted">· {dataset.currentTermInfo.fileName}</span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Quick reload from Supabase */}
            {isConfigured && onReloadFromSupabase && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleManualReloadSupabase}
                disabled={isSupabaseLoading}
                className="bg-status-completed-bg! text-status-completed! border-status-completed-border! hover:bg-emerald-100!"
                title="Tải lại dữ liệu mới nhất từ Supabase"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSupabaseLoading ? 'animate-spin' : ''}`} />
                <span>{isSupabaseLoading ? 'Đang tải Supabase...' : 'Tải lại từ Supabase'}</span>
              </Button>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsExpanded(!isExpanded)}
            >
              <span>{isExpanded ? 'Thu gọn' : 'Nạp file thủ công (dự phòng)'}</span>
              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </Button>
          </div>
        </div>

        {/* Expanded Panel */}
        {isExpanded && (
          <div className="mt-4 pt-4 border-t border-border-hairline space-y-4">
            {/* Block 1: Supabase Connection & Term Selector */}
            <div className="bg-surface-subtle p-4 rounded-[var(--radius-lg)] border border-border-hairline flex flex-wrap items-center justify-between gap-4">
              <div className="flex-1 min-w-[280px]">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-status-completed" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-ink-primary">
                    Cơ sở dữ liệu Supabase (Tự động nạp trực tiếp)
                  </h3>
                </div>
                <p className="text-xs text-ink-muted mt-1">
                  Dữ liệu được nạp tự động qua API Supabase từ các bảng{' '}
                  <code className="text-ink-primary">std_stt</code>, <code className="text-ink-primary">aca_trans</code>,{' '}
                  <code className="text-ink-primary">exemption</code>, <code className="text-ink-primary">course_list</code>...
                </p>
              </div>

              {isConfigured ? (
                <div className="flex items-center gap-3">
                  {availableTerms.length > 1 && (
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-ink-muted" />
                      <select
                        value={selectedTermKey}
                        onChange={handleTermChange}
                        disabled={isSupabaseLoading}
                        aria-label="Chọn học kỳ từ Supabase"
                        className="text-xs font-semibold bg-surface border border-border-hairline rounded-[var(--radius-sm)] px-2.5 py-1.5 text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-red/30 cursor-pointer"
                      >
                        {availableTerms.map((t) => (
                          <option
                            key={`${t.semester}_${t.year}_${t.half || ''}`}
                            value={`${t.semester}_${t.year}_${t.half || ''}`}
                          >
                            Kỳ: {formatSemester(t.label)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleManualReloadSupabase}
                    disabled={isSupabaseLoading}
                    className="bg-status-completed! hover:bg-emerald-800!"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSupabaseLoading ? 'animate-spin' : ''}`} />
                    <span>{isSupabaseLoading ? 'Đang đồng bộ...' : 'Đồng bộ lại từ Supabase'}</span>
                  </Button>
                </div>
              ) : (
                <StatusBadge variant="warning">
                  Chưa cấu hình Supabase URL &amp; Key (.env.local)
                </StatusBadge>
              )}
            </div>

            {/* Block 2: Manual Upload 2 Excel files (Dự phòng khi mất mạng hoặc kiểm tra file mới) */}
            <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-primary">
                    Phương án dự phòng: Nạp thủ công 2 file Excel (.xlsx)
                  </h3>
                  <p className="text-xs text-ink-muted">
                    Sử dụng khi bạn muốn kiểm tra dữ liệu từ file Excel xuất trước khi đưa lên Supabase
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* File 1: course_sequence_mapping.xlsx */}
                <div className="border border-dashed border-slate-300 rounded-[var(--radius-lg)] p-3.5 bg-surface-subtle/60 hover:bg-surface-subtle transition-colors">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-[var(--radius-sm)] bg-status-completed-bg text-status-completed border border-status-completed-border flex items-center justify-center shrink-0">
                      <Layers className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-ink-primary">
                        FILE 1 — course_sequence_mapping.xlsx
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        Sheet <code className="text-ink-secondary">Subj. List</code> + các sheet lộ trình ngành
                      </p>
                      <input
                        type="file"
                        accept=".xlsx, .xls, .zip"
                        aria-label="Chọn File 1 course_sequence_mapping.xlsx"
                        onChange={(e) => setFile1(e.target.files?.[0] || null)}
                        className="mt-2 block w-full text-xs text-ink-muted file:mr-2 file:py-1 file:px-2.5 file:rounded-[var(--radius-sm)] file:border-0 file:text-xs file:font-medium file:bg-status-completed-bg file:text-status-completed hover:file:bg-emerald-100 cursor-pointer"
                      />
                      {file1 && (
                        <p className="mt-1 text-[11px] text-status-completed truncate font-mono">
                          ✓ {file1.name} ({(file1.size / 1024).toFixed(0)} KB)
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* File 2: Tong_Hop_Lop_....xlsx */}
                <div className="border border-dashed border-slate-300 rounded-[var(--radius-lg)] p-3.5 bg-surface-subtle/60 hover:bg-surface-subtle transition-colors">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-[var(--radius-sm)] bg-status-studying-bg text-status-studying border border-status-studying-border flex items-center justify-center shrink-0">
                      <FileSpreadsheet className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-ink-primary">
                        FILE 2 — Tong_Hop_Lop_....xlsx
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        Sheet <code className="text-ink-secondary">Std. stt</code>, <code className="text-ink-secondary">Aca. trans</code>, <code className="text-ink-secondary">Exemption</code>...
                      </p>
                      <input
                        type="file"
                        accept=".xlsx, .xls, .zip"
                        aria-label="Chọn File 2 Tong_Hop_Lop.xlsx"
                        onChange={(e) => setFile2(e.target.files?.[0] || null)}
                        className="mt-2 block w-full text-xs text-ink-muted file:mr-2 file:py-1 file:px-2.5 file:rounded-[var(--radius-sm)] file:border-0 file:text-xs file:font-medium file:bg-status-studying-bg file:text-status-studying hover:file:bg-sky-100 cursor-pointer"
                      />
                      {file2 && (
                        <p className="mt-1 text-[11px] text-status-completed truncate font-mono">
                          ✓ {file2.name} ({(file2.size / 1024).toFixed(0)} KB)
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleLoadSample}
                  disabled={isProcessing}
                >
                  <Sparkles className="w-3.5 h-3.5 text-status-warning" />
                  <span>Dùng bộ dữ liệu mẫu tĩnh ({formatSemester('Fall 2026')})</span>
                </Button>

                <Button
                  variant="primary"
                  size="md"
                  onClick={handleProcessUploadedFiles}
                  disabled={!file1 || !file2 || isProcessing}
                >
                  <UploadCloud className="w-4 h-4" />
                  <span>{isProcessing ? 'Đang đọc file Excel...' : 'Xử lý 2 file Excel đã chọn'}</span>
                </Button>
              </div>
            </div>

            {/* Error banner */}
            {(processError || dataset.errorMessages.length > 0) && (
              <div className="p-3 bg-status-failed-bg border border-status-failed-border rounded-[var(--radius-md)] text-xs text-status-failed flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Thông báo nguồn dữ liệu:</p>
                  <p>{processError || dataset.errorMessages.join('; ')}</p>
                </div>
              </div>
            )}

            {/* Status Statistics when loaded */}
            {dataset.isLoaded && (
              <div className="p-3.5 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)]">
                <div className="flex flex-wrap items-center gap-6 text-xs text-ink-secondary">
                  <div className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-status-studying" />
                    <span>Sinh viên (std_stt):</span>
                    <strong className="text-ink-primary font-mono">{dataset.studentCount}</strong>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-status-ne" />
                    <span>Bản ghi điểm (aca_trans):</span>
                    <strong className="text-ink-primary font-mono">{dataset.transcriptCount.toLocaleString()}</strong>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <GraduationCap className="w-3.5 h-3.5 text-status-completed" />
                    <span>Môn học (subject_list):</span>
                    <strong className="text-ink-primary font-mono">{dataset.courseCount}</strong>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-status-elective" />
                    <span>Sheet lộ trình:</span>
                    <strong className="text-ink-primary font-mono">{dataset.sequenceSheets.size} ngành</strong>
                  </div>
                </div>

                <div className="mt-2 pt-2 border-t border-border-hairline flex flex-wrap gap-1.5 items-center">
                  <span className="text-[11px] text-ink-muted">Các nguồn đã kết nối:</span>
                  {dataset.loadedSheets.map((sheet, idx) => (
                    <span
                      key={idx}
                      className="text-[11px] font-mono text-ink-secondary bg-surface border border-border-hairline px-1.5 py-0.5 rounded-[var(--radius-sm)]"
                    >
                      {sheet}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
