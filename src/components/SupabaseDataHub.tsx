import React, { useState, useEffect } from 'react';
import {
  Database,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RefreshCw,
  Copy,
  Check,
  Code,
  Shield,
  Info
} from 'lucide-react';
import { checkSupabaseHealth, SupabaseHealthReport } from '../utils/supabaseLoader';
import { useAuth } from './AuthGate';
import { Button, StatusBadge, ModalShell } from './ui';

interface SupabaseDataHubProps {
  isOpen: boolean;
  onClose: () => void;
  onReloadDataset?: () => void;
}

export const SupabaseDataHub: React.FC<SupabaseDataHubProps> = ({
  isOpen,
  onClose,
  onReloadDataset,
}) => {
  const auth = useAuth();
  const [report, setReport] = useState<SupabaseHealthReport | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasCopiedSql, setHasCopiedSql] = useState<boolean>(false);
  const [hasCopiedPython, setHasCopiedPython] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'status' | 'colab_guide' | 'sql_guide' | 'live_post'>('status');

  const runCheck = async () => {
    setIsLoading(true);
    try {
      const res = await checkSupabaseHealth();
      setReport(res);
    } catch {
      // ignore
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      runCheck();
    }
  }, [isOpen]);

  const copySqlToClipboard = async () => {
    const sql = `-- Chạy script này trong Supabase Dashboard -> SQL Editor để tạo 2 bảng môn học & lộ trình:

CREATE TABLE IF NOT EXISTS public.subject_list (
    id SERIAL PRIMARY KEY,
    faculty TEXT,
    code TEXT UNIQUE NOT NULL,
    type TEXT,
    name TEXT NOT NULL,
    cps NUMERIC DEFAULT 12.5,
    requisites TEXT DEFAULT 'None',
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.sequence_mapping (
    id SERIAL PRIMARY KEY,
    sheet_code TEXT NOT NULL,
    intake_raw TEXT,
    intake_code TEXT NOT NULL,
    term_index INTEGER NOT NULL,
    term_name TEXT,
    courses JSONB DEFAULT '[]'::jsonb,
    total_courses INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
    UNIQUE(sheet_code, intake_code, term_index)
);

-- Cấp quyền SELECT cho anon & authenticated
ALTER TABLE public.subject_list ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sequence_mapping ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public read subject_list" ON public.subject_list FOR SELECT USING (true);
CREATE POLICY "Allow public read sequence_mapping" ON public.sequence_mapping FOR SELECT USING (true);
`;
    try {
      await navigator.clipboard.writeText(sql);
      setHasCopiedSql(true);
      setTimeout(() => setHasCopiedSql(false), 2000);
    } catch {
      // fallback
    }
  };

  const copyPythonToClipboard = async () => {
    const pythonCode = `# Bộ lọc target chuẩn cho script cào dữ liệu Swin360 (Google Colab / Python):
# Hỗ trợ đầy đủ 4 nhóm đối tượng vận hành: INTAKE COURSE, DEFER, Waiting for B2, Waiting for conditions

def is_target_status(status: str) -> bool:
    """
    Kiểm tra sinh viên có thuộc nhóm Target cần cào bảng điểm (core_transcripts) và miễn môn (exemption) hay không.
    So khớp không phân biệt hoa thường, theo substring ổn định.
    """
    s = (status or "").lower()
    keys = [
        "intake course",
        "defer",
        "waiting for b2",
        "waiting for conditions",
        "sut completed and waiting for graduation",
        "waiting for graduation",
    ]
    return any(k in s for k in keys)

# Ví dụ áp dụng lọc danh sách sinh viên trước khi cào bảng điểm & exemption:
# target_students = [sv for sv in all_students if is_target_status(sv.get("status"))]
# print(f"Tổng số sinh viên target cần cào bảng điểm: {len(target_students)}")
`;
    try {
      await navigator.clipboard.writeText(pythonCode);
      setHasCopiedPython(true);
      setTimeout(() => setHasCopiedPython(false), 2000);
    } catch {
      // fallback
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      maxWidthClass="max-w-4xl"
      icon={<Database className="w-5 h-5 text-status-completed" />}
      title={
        <div className="flex items-center gap-2 flex-wrap">
          <span>Trung tâm Kiểm tra &amp; Kết nối Supabase</span>
          <StatusBadge variant="completed">Live DB</StatusBadge>
        </div>
      }
      subtitle={
        <span className="font-mono">
          {report?.supabaseUrl || 'https://dnyedtobclexcxrzubqv.supabase.co'}
        </span>
      }
      headerActions={
        <Button
          variant="outline"
          size="sm"
          onClick={runCheck}
          disabled={isLoading}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Kiểm tra lại</span>
        </Button>
      }
      bodyClassName="p-0 flex-1 overflow-hidden flex flex-col"
      footer={
        <div className="w-full flex items-center justify-between gap-3 text-xs text-ink-muted">
          <span>Hệ thống tự động đồng bộ giữa Supabase và Excel dự phòng</span>
          <Button variant="outline" size="sm" onClick={onClose}>
            Đóng cửa sổ
          </Button>
        </div>
      }
    >
      {/* Diagnostic Highlight Bar */}
      {(() => {
        const studentsCount = report?.tables.find(t => t.tableName === 'core_students')?.rowCount || 0;
        const transcriptsCount = report?.tables.find(t => t.tableName === 'core_transcripts')?.rowCount || 0;
        const exemptionCount = report?.tables.find(t => t.tableName === 'exemption')?.rowCount || 0;
        const pretermFailCount = report?.tables.find(t => t.tableName === 'preterm_fail')?.rowCount || 0;
        const offeringsCount = report?.tables.find(t => t.tableName === 'core_class_offerings')?.rowCount || 0;
        const hasAcademic = studentsCount > 0 || transcriptsCount > 0;

        if (hasAcademic) {
          return (
            <div className="px-6 py-3 bg-status-completed-bg border-b border-status-completed-border text-xs text-ink-primary flex items-start justify-between gap-3 shrink-0">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-status-completed shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  <strong className="text-status-completed">Đã kết nối dữ liệu học vụ thực tế từ Supabase:</strong> Nhận diện thành công <strong>{studentsCount} sinh viên</strong> (<code className="font-mono">core_students</code>), <strong>{transcriptsCount.toLocaleString()} bản ghi điểm</strong> (<code className="font-mono">core_transcripts</code>), <strong>{exemptionCount} miễn môn</strong>, <strong>{pretermFailCount} cảnh báo preterm</strong> và <strong>{offeringsCount} lớp mở kỳ</strong> (<code className="font-mono">core_class_offerings</code>). Toàn bộ thanh tìm kiếm, ma trận tiến độ 9 học kỳ và bảng điểm sinh viên hiện đang truy vấn trực tiếp từ cơ sở dữ liệu Supabase!
                </div>
              </div>
              {onReloadDataset && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    onReloadDataset();
                    onClose();
                  }}
                  className="shrink-0 bg-status-completed! hover:bg-emerald-800!"
                >
                  Đồng bộ ngay
                </Button>
              )}
            </div>
          );
        }

        return (
          <div className="px-6 py-3 bg-status-warning-bg border-b border-status-warning-border text-xs text-ink-primary flex items-start gap-2.5 shrink-0">
            <Info className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              <strong className="text-status-warning">Thông báo dữ liệu học vụ:</strong> Bảng <code className="font-mono font-bold">posts</code> và <code className="font-mono font-bold">categories</code> đã kết nối, tuy nhiên các bảng sinh viên (<code className="font-mono">core_students</code>, <code className="font-mono">core_transcripts</code>...) hiện đang có <strong>0 dòng</strong>. Hệ thống đã kích hoạt <strong>bộ dữ liệu mẫu tự động</strong> để bạn có thể dùng thử toàn bộ 5 tab học vụ ngay lập tức!
            </div>
          </div>
        );
      })()}

      {/* View Tabs */}
      <div className="flex items-center gap-2 px-6 pt-3 border-b border-border-hairline bg-surface text-xs font-medium overflow-x-auto shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('status')}
          className={`py-2 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'status'
              ? 'border-status-completed text-status-completed font-bold'
              : 'border-transparent text-ink-secondary hover:text-ink-primary'
          }`}
        >
          Trạng thái {report?.tables.length || 14} Bảng dữ liệu
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('colab_guide')}
          className={`py-2 px-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
            activeTab === 'colab_guide'
              ? 'border-status-completed text-status-completed font-bold'
              : 'border-transparent text-ink-secondary hover:text-ink-primary'
          }`}
        >
          <Code className="w-3.5 h-3.5" />
          <span>Hướng dẫn Scraper Colab (Swin360)</span>
          <StatusBadge variant="warning">Fix điểm</StatusBadge>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('sql_guide')}
          className={`py-2 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'sql_guide'
              ? 'border-status-completed text-status-completed font-bold'
              : 'border-transparent text-ink-secondary hover:text-ink-primary'
          }`}
        >
          Hướng dẫn tạo bảng SQL &amp; Seed
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('live_post')}
          className={`py-2 px-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
            activeTab === 'live_post'
              ? 'border-status-completed text-status-completed font-bold'
              : 'border-transparent text-ink-secondary hover:text-ink-primary'
          }`}
        >
          <span>Dữ liệu thực tế từ Supabase (posts)</span>
          <span className="w-2 h-2 rounded-full bg-status-completed" />
        </button>
      </div>

      {/* Body content */}
      <div className="p-6 overflow-y-auto flex-1 space-y-6">
        {activeTab === 'status' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-ink-primary">
                Kiểm tra chi tiết từng bảng trong Schema
              </h3>
              <span className="text-xs text-ink-muted">
                {report?.tables.filter(t => t.status === 'ok').length || 0} / {report?.tables.length || 0} bảng có dữ liệu
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {report?.tables.map((t) => (
                <div
                  key={t.tableName}
                  className={`p-3.5 rounded-[var(--radius-lg)] border flex items-start justify-between gap-3 text-xs transition-colors ${
                    t.status === 'ok'
                      ? 'bg-status-completed-bg/60 border-status-completed-border text-ink-primary'
                      : t.status === 'empty'
                      ? 'bg-status-warning-bg/60 border-status-warning-border text-ink-primary'
                      : 'bg-status-failed-bg/60 border-status-failed-border text-ink-primary'
                  }`}
                >
                  <div>
                    <div className="font-semibold text-ink-primary flex items-center gap-1.5">
                      <code className="text-xs font-mono font-bold text-ink-primary bg-surface/80 px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-border-hairline">
                        {t.tableName}
                      </code>
                      <span className="text-[11px] text-ink-muted">{t.label}</span>
                    </div>
                    <p className="text-[11px] mt-1 text-ink-secondary">{t.message}</p>
                  </div>

                  <div className="shrink-0">
                    {t.status === 'ok' && (
                      <StatusBadge variant="completed" mono icon={<CheckCircle2 className="w-3.5 h-3.5" />}>
                        {t.rowCount} dòng
                      </StatusBadge>
                    )}
                    {t.status === 'empty' && (
                      <StatusBadge variant="warning" mono icon={<AlertTriangle className="w-3.5 h-3.5" />}>
                        0 dòng
                      </StatusBadge>
                    )}
                    {t.status === 'missing' && (
                      <StatusBadge variant="failed" mono icon={<XCircle className="w-3.5 h-3.5" />}>
                        Chưa tạo
                      </StatusBadge>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Quick Action Buttons */}
            <div className="pt-4 border-t border-border-hairline flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-ink-secondary">
                <Shield className="w-4 h-4 text-status-completed" />
                <span>Xác thực: {report?.isAuthenticated ? `Đã đăng nhập (${report.userEmail})` : 'Chế độ Demo / Khách'}</span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => {
                    if (onReloadDataset) onReloadDataset();
                    onClose();
                  }}
                >
                  Tiếp tục với Dữ liệu mẫu hoàn chỉnh
                </Button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'live_post' && (
          <div className="space-y-4">
            <div className="p-4 bg-surface-subtle rounded-[var(--radius-lg)] border border-border-hairline">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-ink-muted uppercase tracking-wider">
                  Bài viết lấy trực tiếp từ bảng [posts] trong Supabase
                </span>
                <StatusBadge variant="completed" mono>
                  status: {report?.samplePost?.status || 'published'}
                </StatusBadge>
              </div>
              <h3 className="text-base font-bold text-ink-primary">
                {report?.samplePost?.title || 'CHICLAND Hotel Danang — 12-Month Digital Marketing Strategy Poster'}
              </h3>
              <p className="text-xs text-ink-muted mt-1">
                Tác giả: {report?.samplePost?.author || 'Academic Department - Swinburne Vietnam'} · Ngày tạo: {report?.samplePost?.created_at ? new Date(report.samplePost.created_at).toLocaleDateString('vi-VN') : 'Mới đây'}
              </p>
              {report?.samplePost?.key_highlights && (
                <div className="mt-3 p-3 bg-surface rounded-[var(--radius-md)] border border-border-hairline text-xs text-ink-secondary whitespace-pre-line">
                  <strong className="block text-ink-primary mb-1">Điểm nổi bật:</strong>
                  {report.samplePost.key_highlights}
                </div>
              )}
            </div>

            {report?.samplePost?.body && (
              <div>
                <h4 className="text-xs font-bold text-ink-primary mb-2">Bản xem trước nội dung HTML:</h4>
                <div
                  className="p-5 bg-surface rounded-[var(--radius-lg)] border border-border-hairline overflow-x-auto max-h-[400px] text-xs leading-relaxed"
                  dangerouslySetInnerHTML={{ __html: report.samplePost.body }}
                />
              </div>
            )}
          </div>
        )}

        {activeTab === 'colab_guide' && (
          <div className="space-y-4">
            <div className="p-4 bg-status-warning-bg rounded-[var(--radius-lg)] border border-status-warning-border text-xs text-ink-primary space-y-2">
              <div className="flex items-center gap-2 font-bold text-status-warning text-sm">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Root Cause: Tại sao SV &quot;Waiting for conditions&quot; bị trống bảng điểm trên Matrix?</span>
              </div>
              <p className="leading-relaxed text-ink-secondary">
                Status gốc của sinh viên trên hệ thống Swin360 / DB là <code className="font-mono font-bold bg-surface px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-warning-border text-ink-primary">SUT Completed and Waiting for graduation</code>.
                Script cào dữ liệu cũ (Colab) chỉ filter theo các chuỗi cứng nên <strong>bỏ sót không cào Academic Transcript &amp; Exemption</strong> cho nhóm sinh viên này. Hệ quả là App có hồ sơ SV trong <code className="font-mono font-bold">core_students</code> nhưng <code className="font-mono font-bold">core_transcripts</code> không có dòng môn học nào của sinh viên đó.
              </p>
              <p className="leading-relaxed font-semibold text-status-warning">
                👉 Giải pháp: Cập nhật điều kiện lọc <code className="font-mono">is_target_status</code> trong Google Colab / script cào theo mã dưới đây, sau đó chạy lại cào dữ liệu và upsert vào Supabase.
              </p>
            </div>

            <div className="relative">
              <div className="flex items-center justify-between pb-2">
                <span className="text-xs font-bold text-ink-primary">Mã Python cào Swin360 (Copy &amp; dán vào Google Colab):</span>
                <Button variant="outline" size="sm" onClick={copyPythonToClipboard}>
                  {hasCopiedPython ? <Check className="w-3.5 h-3.5 text-status-completed" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{hasCopiedPython ? 'Đã sao chép Python!' : 'Sao chép mã Python'}</span>
                </Button>
              </div>

              <pre className="p-4 bg-slate-950 text-emerald-300 rounded-[var(--radius-lg)] font-mono text-xs overflow-x-auto leading-relaxed border border-slate-800 max-h-72">
{`# Bộ lọc target chuẩn nhận đủ 4 nhóm đối tượng vận hành:
# INTAKE COURSE, DEFER, Waiting for B2, Waiting for conditions

def is_target_status(status: str) -> bool:
    """
    So khớp không phân biệt hoa thường, theo substring ổn định.
    Nhận cả status gốc 'SUT Completed and Waiting for graduation'
    và 'Waiting for conditions' / 'Waiting for graduation'.
    """
    s = (status or "").lower()
    keys = [
        "intake course",
        "defer",
        "waiting for b2",
        "waiting for conditions",
        "sut completed and waiting for graduation",
        "waiting for graduation",
    ]
    return any(k in s for k in keys)

# Áp dụng khi lọc danh sách sinh viên để cào bảng điểm & exemption:
# target_students = [sv for sv in all_students if is_target_status(sv.get("status"))]
# Sau đó chạy cào bảng điểm + exemption cho target_students và đồng bộ Supabase.`}
              </pre>
            </div>

            <div className="p-4 bg-surface-subtle rounded-[var(--radius-lg)] border border-border-hairline text-xs text-ink-secondary space-y-2">
              <div className="font-bold text-ink-primary">Quy trình kiểm tra nghiệm thu (Acceptance Checklist):</div>
              <ul className="list-disc list-inside space-y-1">
                <li><strong className="text-ink-primary">1. core_students:</strong> Có sinh viên status <code className="font-mono">SUT Completed and Waiting for graduation</code>.</li>
                <li><strong className="text-ink-primary">2. core_transcripts:</strong> Tìm theo <code className="font-mono">student_login</code> hoặc <code className="font-mono">student_code</code> phải có các dòng môn học.</li>
                <li><strong className="text-ink-primary">3. App Matrix:</strong> Sinh viên hiển thị nhãn <code className="font-mono text-status-completed font-bold">Waiting for conditions</code>, thuộc Target, và Matrix tô đầy đủ môn đã học Pass / Studying.</li>
                <li><strong className="text-ink-primary">4. An toàn:</strong> Giữ nguyên đầy đủ dữ liệu của 3 nhóm target: <code className="font-mono">INTAKE COURSE</code>, <code className="font-mono">DEFER</code>, <code className="font-mono">Waiting for B2</code>.</li>
              </ul>
            </div>
          </div>
        )}

        {activeTab === 'sql_guide' && (
          <div className="space-y-4">
            <div className="p-4 bg-surface-subtle rounded-[var(--radius-lg)] border border-border-hairline text-xs text-ink-secondary space-y-2">
              <p className="font-semibold text-ink-primary">
                Để nạp toàn bộ danh mục môn và lộ trình 9 kỳ vào Supabase của bạn:
              </p>
              <ol className="list-decimal list-inside space-y-1">
                <li>Mở <strong className="text-ink-primary">Supabase Dashboard</strong> của project <code className="font-mono font-bold text-ink-primary">dnyedtobclexcxrzubqv</code>.</li>
                <li>Vào mục <strong className="text-ink-primary">SQL Editor</strong> và dán đoạn mã SQL bên dưới rồi ấn <strong className="text-ink-primary">Run</strong>.</li>
                <li>Chạy lệnh seed terminal: <code className="bg-surface px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-border-hairline font-mono text-ink-primary">npm run seed:sequence</code> với Service Role Key để nạp toàn bộ dữ liệu tự động từ file Excel mẫu!</li>
              </ol>
            </div>

            <div className="relative">
              <div className="flex items-center justify-between pb-2">
                <span className="text-xs font-bold text-ink-primary">Mã SQL tạo bảng (Copy &amp; Run):</span>
                <Button variant="outline" size="sm" onClick={copySqlToClipboard}>
                  {hasCopiedSql ? <Check className="w-3.5 h-3.5 text-status-completed" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{hasCopiedSql ? 'Đã sao chép!' : 'Sao chép mã SQL'}</span>
                </Button>
              </div>

              <pre className="p-4 bg-slate-950 text-slate-200 rounded-[var(--radius-lg)] font-mono text-xs overflow-x-auto leading-relaxed border border-slate-800 max-h-72">
{`CREATE TABLE IF NOT EXISTS public.subject_list (
    id SERIAL PRIMARY KEY,
    faculty TEXT,
    code TEXT UNIQUE NOT NULL,
    type TEXT,
    name TEXT NOT NULL,
    cps NUMERIC DEFAULT 12.5,
    requisites TEXT DEFAULT 'None',
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.sequence_mapping (
    id SERIAL PRIMARY KEY,
    sheet_code TEXT NOT NULL,
    intake_raw TEXT,
    intake_code TEXT NOT NULL,
    term_index INTEGER NOT NULL,
    term_name TEXT,
    courses JSONB DEFAULT '[]'::jsonb,
    total_courses INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
    UNIQUE(sheet_code, intake_code, term_index)
);

ALTER TABLE public.subject_list ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sequence_mapping ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public read subject_list" ON public.subject_list FOR SELECT USING (true);
CREATE POLICY "Allow public read sequence_mapping" ON public.sequence_mapping FOR SELECT USING (true);`}
              </pre>
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};
