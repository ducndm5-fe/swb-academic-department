import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Play,
  Square,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Clock,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { Button } from '../ui';

const SEASONS = ['Spring', 'Summer', 'Fall'] as const;
type SeasonName = (typeof SEASONS)[number];
const YEARS = [2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030];

interface ModuleState {
  offerings: boolean;
  roster: boolean;
  schedule: boolean;
  attendance: boolean;
  preterm: boolean;
  lecturers: boolean;
  students: boolean;
  transcripts: boolean;
}

interface PhaseStatus {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'done' | 'skipped' | 'error';
  detail?: string;
}

interface TableResultRow {
  key: string;
  table: string;
  layer: 'legacy' | 'core';
  term?: string;
  scraped: number;
  written: number;
  status: 'ok' | 'dry_run' | 'skipped' | 'error';
  message?: string;
}

interface LogLine {
  id: number;
  at: string;
  level: 'info' | 'ok' | 'warn' | 'error';
  message: string;
}

interface SyncLogRecord {
  id?: number | string;
  created_at?: string;
  semester?: string | null;
  year?: number | null;
  table_name?: string | null;
  rows_affected?: number | null;
  status?: string | null;
  message?: string | null;
}

interface DoneSummary {
  aborted: boolean;
  dryRun: boolean;
  durationMs: number;
  badDatesCount: number;
  badDatesSample: string[];
  totals: {
    tablesOk: number;
    tablesSkipped: number;
    tablesError: number;
    totalScraped: number;
    totalWritten: number;
  };
}

const INITIAL_PHASES: PhaseStatus[] = [
  { id: 'auth', label: 'Xác thực cookie & kỳ học', status: 'pending' },
  { id: 'terms', label: 'Cào theo kỳ học', status: 'pending' },
  { id: 'lecturers', label: 'Giảng viên', status: 'pending' },
  { id: 'students', label: 'Hồ sơ & trạng thái SV', status: 'pending' },
  { id: 'transcripts', label: 'Bảng điểm & miễn giảm', status: 'pending' },
  { id: 'core', label: 'Đồng bộ core_*', status: 'pending' },
];

const MODULE_ITEMS: Array<{
  key: keyof ModuleState;
  label: string;
  hint: string;
  group: 'core' | 'inherited';
}> = [
  { key: 'offerings', label: 'Lớp, môn & phân công GV', hint: 'terms · core_courses · core_class_offerings · core_class_lecturers', group: 'core' },
  { key: 'lecturers', label: 'Giảng viên & nhân sự', hint: 'core_people', group: 'core' },
  { key: 'students', label: 'Hồ sơ & trạng thái SV', hint: 'core_students', group: 'core' },
  { key: 'roster', label: 'DS SV theo lớp (kế thừa)', hint: 'std_list', group: 'inherited' },
  { key: 'schedule', label: 'Lịch học từng buổi (kế thừa)', hint: 'sched_list', group: 'inherited' },
  { key: 'attendance', label: 'Điểm danh chi tiết (kế thừa)', hint: 'attendance', group: 'inherited' },
  { key: 'preterm', label: 'PreTerm Fail (kế thừa)', hint: 'preterm_fail', group: 'inherited' },
  { key: 'transcripts', label: 'Bảng điểm & miễn giảm (kế thừa)', hint: 'v_transcripts (backing) · exemption', group: 'inherited' },
];

interface SyncRunnerPanelProps {
  onSyncCompleted?: () => void;
}

export const SyncRunnerPanel: React.FC<SyncRunnerPanelProps> = ({ onSyncCompleted }) => {
  // Never persist cookie in localStorage — memory state only!
  const [cookieInput, setCookieInput] = useState<string>('');
  const [showCookie, setShowCookie] = useState<boolean>(false);

  const [fromSeason, setFromSeason] = useState<SeasonName>('Fall');
  const [fromYear, setFromYear] = useState<number>(2026);
  const [toSeason, setToSeason] = useState<SeasonName>('Fall');
  const [toYear, setToYear] = useState<number>(2026);

  const [modules, setModules] = useState<ModuleState>({
    offerings: true,
    roster: true,
    schedule: true,
    attendance: false,
    preterm: true,
    lecturers: true,
    students: true,
    transcripts: false,
  });

  const [syncCore, setSyncCore] = useState<boolean>(true);
  const [syncLegacy, setSyncLegacy] = useState<boolean>(false);
  const [dryRun, setDryRun] = useState<boolean>(false);

  const [hasServiceRoleKey, setHasServiceRoleKey] = useState<boolean | null>(null);
  const [backendUnavailable, setBackendUnavailable] = useState<boolean>(false);
  const [isTestingCookie, setIsTestingCookie] = useState<boolean>(false);
  const [cookieStatus, setCookieStatus] = useState<{
    ok: boolean;
    message: string;
    termLabels?: string[];
  } | null>(null);

  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [phases, setPhases] = useState<PhaseStatus[]>(INITIAL_PHASES);
  const [progress, setProgress] = useState<{
    current: number;
    total: number;
    item: string;
    detail?: string;
  } | null>(null);
  const [tableResults, setTableResults] = useState<TableResultRow[]>([]);
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [isLogsExpanded, setIsLogsExpanded] = useState<boolean>(true);
  const [doneSummary, setDoneSummary] = useState<DoneSummary | null>(null);

  const [historyRows, setHistoryRows] = useState<SyncLogRecord[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);
  const logIdRef = useRef<number>(1);
  const logScrollRef = useRef<HTMLDivElement | null>(null);

  const getBearerToken = async (): Promise<string | null> => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return session?.access_token || null;
  };

  const appendLog = useCallback((level: LogLine['level'], message: string) => {
    const entry: LogLine = {
      id: logIdRef.current++,
      at: new Date().toLocaleTimeString('vi-VN', { hour12: false }),
      level,
      message,
    };
    setLogs((prev) => [...prev.slice(-240), entry]);
  }, []);

  useEffect(() => {
    if (logScrollRef.current && isLogsExpanded) {
      logScrollRef.current.scrollTop = logScrollRef.current.scrollHeight;
    }
  }, [logs, isLogsExpanded]);

  const loadSyncStatus = useCallback(async () => {
    const token = await getBearerToken();
    if (!token) return;
    try {
      const res = await fetch('/api/data-sync/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = (await res.json()) as { hasServiceRoleKey?: boolean };
        const hasKey = Boolean(data.hasServiceRoleKey);
        setBackendUnavailable(false);
        setHasServiceRoleKey(hasKey);
        setSyncLegacy(hasKey);
      } else if (res.status === 404 || res.status === 405 || !contentType.includes('application/json')) {
        setBackendUnavailable(true);
      }
    } catch {
      setBackendUnavailable(true);
    }
  }, []);

  const loadSyncHistory = useCallback(async () => {
    setIsLoadingHistory(true);
    try {
      const { data, error } = await (supabase as any)
        .from('sync_log')
        .select('id, created_at, semester, year, table_name, rows_affected, status, message')
        .order('created_at', { ascending: false })
        .limit(15);
      if (!error && Array.isArray(data)) {
        setHistoryRows(data as SyncLogRecord[]);
      }
    } catch {
      // Ignore if sync_log missing
    } finally {
      setIsLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    void loadSyncStatus();
    void loadSyncHistory();
  }, [loadSyncStatus, loadSyncHistory]);

  const handleTestCookie = async () => {
    const trimmed = cookieInput.trim();
    if (!trimmed) {
      setCookieStatus({ ok: false, message: 'Vui lòng dán giá trị PHPSESSID từ Swin360.' });
      return;
    }
    const token = await getBearerToken();
    if (!token) {
      setCookieStatus({ ok: false, message: 'Vui lòng đăng nhập trước khi kiểm tra cookie.' });
      return;
    }

    setIsTestingCookie(true);
    setCookieStatus(null);
    try {
      const res = await fetch('/api/data-sync/test-cookie', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ cookies: trimmed }),
      });
      if (res.status === 405) {
        setBackendUnavailable(true);
        setCookieStatus({
          ok: false,
          message:
            'Bản triển khai hiện tại chưa kích hoạt API /api/data-sync/* (HTTP 405). Hãy deploy lại bản mới nhất (đã kèm Vercel Functions trong thư mục api/) hoặc chạy bằng server.ts.',
        });
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        terms?: Array<{ label: string }>;
      };
      if (!res.ok || !data.ok) {
        setCookieStatus({ ok: false, message: data.error || `Cookie không hợp lệ (${res.status}).` });
        return;
      }
      const labels = (data.terms || []).map((t) => t.label);
      setCookieStatus({
        ok: true,
        message: `Kết nối tốt — Swin360 trả về ${labels.length} kỳ học.`,
        termLabels: labels.slice(-6),
      });
    } catch (err) {
      setCookieStatus({
        ok: false,
        message: err instanceof Error ? err.message : 'Lỗi kết nối tới server.',
      });
    } finally {
      setIsTestingCookie(false);
    }
  };

  const handleStartSync = async () => {
    const trimmed = cookieInput.trim();
    if (!trimmed) {
      setCookieStatus({ ok: false, message: 'Vui lòng dán PHPSESSID trước khi đồng bộ.' });
      return;
    }
    const anyModule = Object.values(modules).some(Boolean);
    if (!anyModule) {
      appendLog('warn', 'Hãy chọn ít nhất 1 nhóm dữ liệu cần cào.');
      return;
    }
    const token = await getBearerToken();
    if (!token) {
      appendLog('error', 'Phiên đăng nhập không hợp lệ — vui lòng đăng nhập lại.');
      return;
    }

    setIsRunning(true);
    setPhases(INITIAL_PHASES.map((p) => ({ ...p, status: 'pending', detail: undefined })));
    setProgress(null);
    setTableResults([]);
    setLogs([]);
    setDoneSummary(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch('/api/data-sync/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          cookies: trimmed,
          fromSeason,
          fromYear,
          toSeason,
          toYear,
          modules,
          syncCore,
          syncLegacy,
          dryRun,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        if (res.status === 405) {
          setBackendUnavailable(true);
          appendLog(
            'error',
            'Bản triển khai hiện tại chưa có API POST /api/data-sync/run (HTTP 405). Hãy redeploy bản mới nhất (đã thêm Serverless Functions /api/* cho Vercel và cập nhật vercel.json) hoặc chạy server.ts.'
          );
          return;
        }
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        appendLog('error', errJson.error || `Lỗi server (${res.status}).`);
        return;
      }

      if (!res.body) {
        appendLog('error', 'Server không trả về stream tiến trình.');
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      const handleEvent = (ev: any) => {
        if (!ev || typeof ev !== 'object') return;
        if (ev.type === 'init') {
          appendLog(
            'info',
            `Bắt đầu ${ev.dryRun ? 'chạy thử (Dry-run)' : 'đồng bộ thật'} cho kỳ: ${(ev.terms || []).join(', ')}`
          );
        } else if (ev.type === 'phase') {
          setPhases((prev) =>
            prev.map((p) =>
              p.id === ev.phaseId
                ? { ...p, status: ev.status, detail: ev.detail ?? p.detail }
                : p
            )
          );
        } else if (ev.type === 'progress') {
          setProgress({
            current: ev.current,
            total: ev.total,
            item: ev.item,
            detail: ev.detail,
          });
          if (ev.level === 'error') {
            appendLog('error', `${ev.item}: ${ev.detail || 'lỗi'}`);
          }
        } else if (ev.type === 'table') {
          const row: TableResultRow = {
            key: `${ev.layer}-${ev.table}-${ev.term || 'all'}-${Date.now()}-${Math.random()}`,
            table: ev.table,
            layer: ev.layer,
            term: ev.term,
            scraped: ev.scraped ?? 0,
            written: ev.written ?? 0,
            status: ev.status,
            message: ev.message,
          };
          setTableResults((prev) => [...prev, row]);
          const lvl = ev.status === 'error' ? 'error' : ev.status === 'skipped' ? 'warn' : 'ok';
          appendLog(
            lvl,
            `[${ev.layer}] ${ev.table}${ev.term ? ` (${ev.term})` : ''}: cào ${ev.scraped} · ghi ${ev.written} — ${ev.message || ev.status}`
          );
        } else if (ev.type === 'log') {
          appendLog(ev.level || 'info', ev.message || '');
        } else if (ev.type === 'done') {
          setDoneSummary(ev as DoneSummary);
          appendLog(
            ev.aborted ? 'warn' : ev.totals?.tablesError > 0 ? 'warn' : 'ok',
            `Hoàn tất sau ${((ev.durationMs || 0) / 1000).toFixed(1)}s — OK: ${ev.totals?.tablesOk ?? 0}, Bỏ qua: ${ev.totals?.tablesSkipped ?? 0}, Lỗi: ${ev.totals?.tablesError ?? 0}.`
          );
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          const trimmedLine = line.trim();
          if (!trimmedLine) continue;
          try {
            handleEvent(JSON.parse(trimmedLine));
          } catch {
            // Skip malformed chunk
          }
        }
      }
      if (buffer.trim()) {
        try {
          handleEvent(JSON.parse(buffer.trim()));
        } catch {
          // Ignore trailing partial chunk
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        appendLog('warn', 'Đã gửi yêu cầu dừng tiến trình.');
      } else {
        appendLog('error', err instanceof Error ? err.message : 'Lỗi mạng khi đồng bộ.');
      }
    } finally {
      abortRef.current = null;
      setIsRunning(false);
      void loadSyncHistory();
      if (!dryRun) {
        onSyncCompleted?.();
      }
    }
  };

  const handleStopSync = () => {
    abortRef.current?.abort();
  };

  const toggleModule = (key: keyof ModuleState) => {
    setModules((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const progressPct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.current / progress.total) * 100))
      : 0;

  return (
    <div className="space-y-4">
      {/* Backend availability notice */}
      {backendUnavailable && (
        <div className="flex items-start gap-2.5 px-4 py-3 bg-rose-50/80 border border-rose-200 rounded-[var(--radius-lg)] text-xs text-rose-900">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-semibold">
              Máy chủ hiện tại chưa phục vụ API <span className="font-mono">/api/data-sync/*</span>
            </p>
            <p className="text-rose-800/90 leading-relaxed">
              Nếu bạn đang xem trên Vercel, hãy <strong>redeploy</strong> bản mới nhất để kích hoạt các Serverless Functions trong <span className="font-mono">api/data-sync/</span>. Nếu đang chạy local/dev, hãy đảm bảo server khởi chạy bằng <span className="font-mono">npm run dev</span> (<span className="font-mono">tsx server.ts</span>) thay vì <span className="font-mono">vite</span> thuần.
            </p>
          </div>
        </div>
      )}

      {/* Server capability notice (no API key input!) */}
      {!backendUnavailable && hasServiceRoleKey === false && (
        <div className="flex items-start gap-2.5 px-4 py-3 bg-amber-50/80 border border-amber-200 rounded-[var(--radius-lg)] text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-semibold">
              Server chưa được cấu hình <span className="font-mono">SUPABASE_SERVICE_ROLE_KEY</span>
            </p>
            <p className="text-amber-800/90 leading-relaxed">
              Bạn vẫn có thể <strong>Kiểm tra cookie</strong>, chạy <strong>Dry-run</strong> để xem trước toàn bộ số lượng bản ghi từ Swin360, và đồng bộ vào các bảng <span className="font-mono">core_* / terms</span> nếu tài khoản có quyền ghi RLS. Để ghi full-refresh các bảng legacy từ server, hãy thêm biến <span className="font-mono">SUPABASE_SERVICE_ROLE_KEY</span> ở phần Secrets/biến môi trường server.
            </p>
          </div>
        </div>
      )}

      {/* Main Config & Live Progress Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] gap-4 items-start">
        {/* LEFT: Configuration form */}
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="swin360-sync-cookie"
                className="text-xs font-semibold text-ink-primary"
              >
                PHPSESSID từ Swin360
              </label>
              <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Không lưu ổ cứng
              </span>
            </div>
            <div className="relative flex items-center">
              <input
                id="swin360-sync-cookie"
                type={showCookie ? 'text' : 'password'}
                value={cookieInput}
                onChange={(e) => setCookieInput(e.target.value)}
                placeholder="Dán PHPSESSID=... hoặc chuỗi cookie"
                autoComplete="off"
                spellCheck={false}
                disabled={isRunning}
                className="w-full h-9 pl-3 pr-9 rounded-[var(--radius-md)] border border-border-hairline bg-surface text-xs font-mono text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-navy/25 focus:border-brand-navy disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowCookie((v) => !v)}
                className="absolute right-2 p-1 text-ink-muted hover:text-ink-primary"
                aria-label={showCookie ? 'Ẩn cookie' : 'Hiện cookie'}
              >
                {showCookie ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => void handleTestCookie()}
                disabled={isTestingCookie || isRunning}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-navy hover:underline disabled:opacity-50 whitespace-nowrap"
              >
                {isTestingCookie ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>Kiểm tra cookie &amp; tải danh sách kỳ</span>
              </button>
            </div>
            {cookieStatus && (
              <div
                className={`text-xs px-2.5 py-2 rounded-[var(--radius-md)] border ${
                  cookieStatus.ok
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50/70 border-rose-200 text-rose-900'
                }`}
              >
                <div>{cookieStatus.message}</div>
                {cookieStatus.termLabels && cookieStatus.termLabels.length > 0 && (
                  <div className="text-[11px] font-mono text-emerald-800/80 mt-1">
                    Gần nhất: {cookieStatus.termLabels.join(' · ')}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Term Range */}
          <div className="pt-3 border-t border-border-hairline space-y-2.5">
            <div className="text-xs font-semibold text-ink-primary">Khoảng kỳ học cần đồng bộ</div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <span className="text-[11px] text-ink-muted">Từ kỳ</span>
                <div className="flex gap-1.5">
                  <select
                    value={fromSeason}
                    onChange={(e) => setFromSeason(e.target.value as SeasonName)}
                    disabled={isRunning}
                    className="flex-1 h-8 px-2 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary"
                  >
                    {SEASONS.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                  <select
                    value={fromYear}
                    onChange={(e) => setFromYear(Number(e.target.value))}
                    disabled={isRunning}
                    className="w-[72px] h-8 px-2 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs font-mono text-ink-primary"
                  >
                    {YEARS.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <span className="text-[11px] text-ink-muted">Đến kỳ</span>
                <div className="flex gap-1.5">
                  <select
                    value={toSeason}
                    onChange={(e) => setToSeason(e.target.value as SeasonName)}
                    disabled={isRunning}
                    className="flex-1 h-8 px-2 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary"
                  >
                    {SEASONS.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                  <select
                    value={toYear}
                    onChange={(e) => setToYear(Number(e.target.value))}
                    disabled={isRunning}
                    className="w-[72px] h-8 px-2 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs font-mono text-ink-primary"
                  >
                    {YEARS.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* Module checkboxes */}
          <div className="pt-3 border-t border-border-hairline space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink-primary">Chọn bảng dữ liệu</span>
              <button
                type="button"
                disabled={isRunning}
                onClick={() => {
                  const allOn = Object.values(modules).every(Boolean);
                  setModules({
                    offerings: !allOn,
                    roster: !allOn,
                    schedule: !allOn,
                    attendance: !allOn,
                    preterm: !allOn,
                    lecturers: !allOn,
                    students: !allOn,
                    transcripts: !allOn,
                  });
                }}
                className="text-[11px] font-medium text-brand-navy hover:underline disabled:opacity-50"
              >
                {Object.values(modules).every(Boolean) ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
              </button>
            </div>
            <div className="space-y-1.5">
              {MODULE_ITEMS.map((item) => (
                <label
                  key={item.key}
                  className="flex items-start gap-2.5 px-2.5 py-1.5 rounded-[var(--radius-md)] hover:bg-surface-subtle cursor-pointer transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={modules[item.key]}
                    onChange={() => toggleModule(item.key)}
                    disabled={isRunning}
                    className="mt-0.5 rounded border-border-hairline text-brand-navy focus:ring-brand-navy/30"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-medium text-ink-primary leading-tight">
                      {item.label}
                    </span>
                    <span className="block text-[11px] font-mono text-ink-muted truncate mt-0.5">
                      {item.hint}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          {/* Write target toggles */}
          <div className="pt-3 border-t border-border-hairline space-y-2">
            <div className="text-xs font-semibold text-ink-primary">Đích ghi dữ liệu</div>
            <label className="flex items-center gap-2 text-xs text-ink-primary cursor-pointer">
              <input
                type="checkbox"
                checked={syncCore}
                onChange={(e) => setSyncCore(e.target.checked)}
                disabled={isRunning}
                className="rounded border-border-hairline text-emerald-600 focus:ring-emerald-500/30"
              />
              <span>Ghi sang hệ bảng mới (<span className="font-mono">terms, core_*</span>)</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-ink-primary cursor-pointer">
              <input
                type="checkbox"
                checked={syncLegacy}
                onChange={(e) => setSyncLegacy(e.target.checked)}
                disabled={isRunning}
                className="rounded border-border-hairline text-brand-navy focus:ring-brand-navy/30"
              />
              <span>Ghi thêm bảng kế thừa (<span className="font-mono">std_list, sched_list, attendance, preterm_fail, exemption</span>)</span>
            </label>
            {hasServiceRoleKey === false && (
              <p className="text-[11px] text-amber-800 pl-5 leading-snug">
                Tạm bỏ chọn mặc định vì server chưa có <span className="font-mono">SUPABASE_SERVICE_ROLE_KEY</span> — chỉ sync hệ bảng <span className="font-mono">core_*</span> trước cho mượt.
              </p>
            )}
            <label className="flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={dryRun}
                onChange={(e) => setDryRun(e.target.checked)}
                disabled={isRunning}
                className="rounded border-border-hairline text-amber-600 focus:ring-amber-500/30"
              />
              <span>Chạy thử (Dry-run — chỉ cào kiểm tra, không ghi DB)</span>
            </label>
          </div>

          {/* Primary Action */}
          <div className="pt-2 flex items-center gap-2">
            {isRunning ? (
              <Button variant="danger" size="md" onClick={handleStopSync} className="w-full justify-center">
                <Square className="w-3.5 h-3.5" />
                <span>Dừng đồng bộ</span>
              </Button>
            ) : (
              <Button variant="primary" size="md" onClick={() => void handleStartSync()} className="w-full justify-center">
                <Play className="w-3.5 h-3.5" />
                <span>{dryRun ? 'Chạy thử (Dry-run)' : 'Bắt đầu đồng bộ'}</span>
              </Button>
            )}
          </div>
        </div>

        {/* RIGHT: Live Visual Pipeline & Progress */}
        <div className="space-y-4 min-w-0">
          {/* Step-by-step Visual Pipeline */}
          <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-ink-primary">Tiến trình đồng bộ trực quan</h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  Phát triển trực tiếp từ <span className="font-mono">03_from_swin360_to_supabase_v2.py</span> — không xóa dữ liệu khi rỗng.
                </p>
              </div>
              {doneSummary && (
                <div className="text-xs font-mono tabular-nums text-ink-secondary">
                  {(doneSummary.durationMs / 1000).toFixed(1)}s · {doneSummary.totals.totalScraped.toLocaleString('vi-VN')} dòng cào · {doneSummary.totals.totalWritten.toLocaleString('vi-VN')} dòng ghi
                </div>
              )}
            </div>

            {/* Phase Rail */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {phases.map((p, idx) => {
                const style =
                  p.status === 'done'
                    ? 'border-emerald-200 bg-emerald-50/60 text-emerald-900'
                    : p.status === 'running'
                    ? 'border-sky-300 bg-sky-50/70 text-sky-900'
                    : p.status === 'error'
                    ? 'border-rose-200 bg-rose-50/70 text-rose-900'
                    : 'border-border-hairline bg-surface-subtle/40 text-ink-muted';

                return (
                  <div
                    key={p.id}
                    className={`px-3 py-2.5 rounded-[var(--radius-md)] border transition-colors ${style}`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      {p.status === 'running' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-sky-600" />
                      ) : p.status === 'done' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                      ) : p.status === 'error' ? (
                        <XCircle className="w-3.5 h-3.5 shrink-0 text-rose-600" />
                      ) : (
                        <span className="w-4 h-4 rounded-full border border-current/30 text-[10px] font-mono flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                      )}
                      <span className="truncate">{p.label}</span>
                    </div>
                    <div className="text-[11px] opacity-80 truncate mt-1 font-mono">
                      {p.detail || (p.status === 'skipped' ? 'Bỏ qua' : p.status === 'pending' ? 'Chờ chạy' : 'Đang xử lý…')}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Active progress bar */}
            {progress && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-medium text-ink-primary truncate">
                    {progress.item}
                  </span>
                  <span className="font-mono tabular-nums text-ink-secondary shrink-0">
                    {progress.current}/{progress.total} ({progressPct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-surface-subtle overflow-hidden">
                  <div
                    className="h-full bg-brand-navy transition-[width] duration-200"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                {progress.detail && (
                  <div className="text-[11px] font-mono text-ink-muted">{progress.detail}</div>
                )}
              </div>
            )}

            {/* Table results summary */}
            {tableResults.length > 0 && (
              <div className="border border-border-hairline rounded-[var(--radius-md)] overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-surface-subtle text-ink-muted text-[11px]">
                    <tr>
                      <th className="text-left font-medium px-3 py-2">Bảng</th>
                      <th className="text-left font-medium px-2 py-2">Nhóm</th>
                      <th className="text-right font-medium px-2 py-2">Cào được</th>
                      <th className="text-right font-medium px-2 py-2">Đã ghi</th>
                      <th className="text-left font-medium px-3 py-2">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline/70">
                    {tableResults.map((row) => (
                      <tr key={row.key} className="hover:bg-surface-subtle/40">
                        <td className="px-3 py-2 font-mono font-medium text-ink-primary whitespace-nowrap">
                          {row.table}
                          {row.term ? (
                            <span className="text-ink-muted font-normal"> · {row.term}</span>
                          ) : null}
                        </td>
                        <td className="px-2 py-2 text-ink-secondary whitespace-nowrap">
                          {row.layer === 'core' ? 'Core mới' : 'Kế thừa'}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-ink-primary">
                          {row.scraped.toLocaleString('vi-VN')}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-ink-primary">
                          {row.written.toLocaleString('vi-VN')}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`text-[11px] font-medium ${
                              row.status === 'ok'
                                ? 'text-emerald-700'
                                : row.status === 'dry_run'
                                ? 'text-sky-700'
                                : row.status === 'skipped'
                                ? 'text-amber-700'
                                : 'text-rose-700'
                            }`}
                          >
                            {row.message || row.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Bad dates notice */}
            {doneSummary && doneSummary.badDatesCount > 0 && (
              <div className="text-xs text-amber-900 bg-amber-50/70 border border-amber-200 rounded-[var(--radius-md)] px-3 py-2">
                Phát hiện <strong className="font-mono">{doneSummary.badDatesCount}</strong> chuỗi ngày không parse được (đã ghi NULL an toàn):{' '}
                <span className="font-mono">{doneSummary.badDatesSample.join(', ')}</span>
              </div>
            )}

            {/* Collapsible Live Log */}
            <div className="border border-border-hairline rounded-[var(--radius-md)] overflow-hidden">
              <button
                type="button"
                onClick={() => setIsLogsExpanded((v) => !v)}
                className="w-full flex items-center justify-between px-3 py-2 bg-surface-subtle/70 text-xs font-medium text-ink-primary hover:bg-surface-subtle transition-colors"
              >
                <span className="inline-flex items-center gap-1.5">
                  {isLogsExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  Nhật ký chi tiết phiên chạy
                </span>
                <span className="font-mono tabular-nums text-[11px] text-ink-muted">{logs.length} dòng</span>
              </button>
              {isLogsExpanded && (
                <div
                  ref={logScrollRef}
                  className="max-h-56 overflow-y-auto px-3 py-2 space-y-1 bg-[#0f172a] text-slate-200 font-mono text-[11px]"
                >
                  {logs.length === 0 ? (
                    <div className="text-slate-400 py-2">Chưa có log — dán PHPSESSID và bấm Bắt đầu đồng bộ để theo dõi trực tiếp.</div>
                  ) : (
                    logs.map((line) => (
                      <div key={line.id} className="flex gap-2 leading-relaxed">
                        <span className="text-slate-500 shrink-0">{line.at}</span>
                        <span
                          className={
                            line.level === 'ok'
                              ? 'text-emerald-400'
                              : line.level === 'warn'
                              ? 'text-amber-300'
                              : line.level === 'error'
                              ? 'text-rose-400'
                              : 'text-slate-200'
                          }
                        >
                          {line.message}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          {/* sync_log History from Supabase */}
          <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-ink-primary">
                <Clock className="w-4 h-4 text-ink-muted" />
                <span>Lịch sử sync_log gần nhất</span>
              </div>
              <button
                type="button"
                onClick={() => void loadSyncHistory()}
                disabled={isLoadingHistory}
                className="inline-flex items-center gap-1 text-xs text-ink-secondary hover:text-ink-primary disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingHistory ? 'animate-spin' : ''}`} />
                <span>Tải lại</span>
              </button>
            </div>
            {historyRows.length === 0 ? (
              <p className="text-xs text-ink-muted">Chưa có lịch sử hoặc bảng sync_log chưa có bản ghi.</p>
            ) : (
              <div className="overflow-x-auto border border-border-hairline rounded-[var(--radius-md)]">
                <table className="w-full text-xs">
                  <thead className="bg-surface-subtle text-ink-muted text-[11px]">
                    <tr>
                      <th className="text-left font-medium px-3 py-2">Thời gian</th>
                      <th className="text-left font-medium px-2 py-2">Bảng</th>
                      <th className="text-left font-medium px-2 py-2">Kỳ</th>
                      <th className="text-right font-medium px-2 py-2">Số dòng</th>
                      <th className="text-left font-medium px-3 py-2">Kết quả</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline/70">
                    {historyRows.map((h, i) => (
                      <tr key={h.id ?? i}>
                        <td className="px-3 py-1.5 font-mono text-[11px] text-ink-muted whitespace-nowrap">
                          {h.created_at
                            ? new Date(h.created_at).toLocaleString('vi-VN', { hour12: false })
                            : '—'}
                        </td>
                        <td className="px-2 py-1.5 font-mono text-ink-primary whitespace-nowrap">
                          {h.table_name || '—'}
                        </td>
                        <td className="px-2 py-1.5 text-ink-secondary whitespace-nowrap">
                          {h.semester && h.year ? `${h.semester} ${h.year}` : '—'}
                        </td>
                        <td className="px-2 py-1.5 text-right font-mono tabular-nums text-ink-primary">
                          {(h.rows_affected ?? 0).toLocaleString('vi-VN')}
                        </td>
                        <td className="px-3 py-1.5 text-[11px] text-ink-secondary truncate max-w-[260px]">
                          <span
                            className={
                              h.status === 'success'
                                ? 'text-emerald-700 font-medium'
                                : h.status === 'error'
                                ? 'text-rose-700 font-medium'
                                : 'text-amber-700 font-medium'
                            }
                          >
                            {h.status || '—'}
                          </span>
                          {h.message ? ` · ${h.message}` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
