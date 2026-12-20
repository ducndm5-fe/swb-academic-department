import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Clock,
  Download,
  Eye,
  ImagePlus,
  Loader2,
  Mail,
  MapPin,
  Save,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { ExamEvidenceEmailItem, ExamEvidenceScreenshot } from '../../types/examEvidence';
import {
  RollCallClassRow,
  RollCallEvidenceRecord,
  RollCallSessionDay,
} from '../../types/rollCallAttendance';
import { downloadEmailEvidenceItem } from '../../services/examEvidenceService';
import { Button } from '../ui';

export interface ClassAttendanceStats {
  totalDays: number;
  totalSlots: number;
  takenDays: number;
  takenSlots: number;
  uncountedDays: number;
  uncountedSlots: number;
  futureDays: number;
  futureSlots: number;
  noDataDays: number;
  noDataSlots: number;
  proxyDays: number;
  proxySlots: number;
  proxyEmails: number;
  proxyScreenshots: number;
  markupDays: number;
  markupSlots: number;
  markupEmails: number;
  markupScreenshots: number;
  dirtyDays: number;
  takenSlotPct: number;
  uncountedSlotPct: number;
  futureSlotPct: number;
  proxySlotPct: number;
  proxyDayPct: number;
  proxyOfTakenSlotPct: number;
}

export function hasAnyRollCallEvidence(record?: RollCallEvidenceRecord | null): boolean {
  if (!record) return false;
  return (
    record.emlItems.length > 0 ||
    record.screenshots.length > 0 ||
    Boolean(record.notes && record.notes.trim())
  );
}

export function computeClassAttendanceStats(
  row: RollCallClassRow,
  evidencesByKey: Record<string, RollCallEvidenceRecord>
): ClassAttendanceStats {
  const totalDays = row.sessionDays.length;
  let totalSlots = 0;
  let takenDays = 0;
  let takenSlots = 0;
  let uncountedDays = 0;
  let uncountedSlots = 0;
  let futureDays = 0;
  let futureSlots = 0;
  let noDataDays = 0;
  let noDataSlots = 0;
  let proxyDays = 0;
  let proxySlots = 0;
  let proxyEmails = 0;
  let proxyScreenshots = 0;
  let markupDays = 0;
  let markupSlots = 0;
  let markupEmails = 0;
  let markupScreenshots = 0;
  let dirtyDays = 0;

  for (const day of row.sessionDays) {
    const slots = Math.max(day.slotCount || 1, 1);
    totalSlots += slots;

    if (day.attendanceState === 'taken') {
      takenDays++;
      takenSlots += slots;
    } else if (day.attendanceState === 'uncounted') {
      uncountedDays++;
      uncountedSlots += slots;
    } else if (day.attendanceState === 'future') {
      futureDays++;
      futureSlots += slots;
    } else {
      noDataDays++;
      noDataSlots += slots;
    }

    const ev = evidencesByKey[day.evidenceKey];
    if (ev?.isDirty) dirtyDays++;
    if (ev && hasAnyRollCallEvidence(ev)) {
      if (ev.isStudentMarkup) {
        markupDays++;
        markupSlots += slots;
        markupEmails += ev.emlItems.length;
        markupScreenshots += ev.screenshots.length;
      } else {
        proxyDays++;
        proxySlots += slots;
        proxyEmails += ev.emlItems.length;
        proxyScreenshots += ev.screenshots.length;
      }
    }
  }

  const effectiveTotalSlots = totalSlots || row.totalSchedSessions || 0;
  const pct = (part: number, whole: number) =>
    whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;

  return {
    totalDays,
    totalSlots: effectiveTotalSlots,
    takenDays,
    takenSlots,
    uncountedDays,
    uncountedSlots,
    futureDays,
    futureSlots,
    noDataDays,
    noDataSlots,
    proxyDays,
    proxySlots,
    proxyEmails,
    proxyScreenshots,
    markupDays,
    markupSlots,
    markupEmails,
    markupScreenshots,
    dirtyDays,
    takenSlotPct: pct(takenSlots, effectiveTotalSlots),
    uncountedSlotPct: pct(uncountedSlots, effectiveTotalSlots),
    futureSlotPct: pct(futureSlots, effectiveTotalSlots),
    proxySlotPct: pct(proxySlots, effectiveTotalSlots),
    proxyDayPct: pct(proxyDays, totalDays),
    proxyOfTakenSlotPct: pct(proxySlots, takenSlots),
  };
}

function formatPct(value: number): string {
  return Number.isInteger(value) ? `${value}%` : `${value.toFixed(1)}%`;
}

type DayListFilter = 'all' | 'taken' | 'uncounted' | 'proxy' | 'markup';

interface ClassDetailPanelProps {
  row: RollCallClassRow;
  evidencesByKey: Record<string, RollCallEvidenceRecord>;
  openUploadDayKeys: Set<string>;
  savingKeys: Set<string>;
  dragOverKey: string | null;
  dayErrors: Record<string, string>;
  dayNotices: Record<string, string>;
  emlInputRefs: React.MutableRefObject<Record<string, HTMLInputElement | null>>;
  imgInputRefs: React.MutableRefObject<Record<string, HTMLInputElement | null>>;
  buildEmptyEvidenceRecord: (
    row: RollCallClassRow,
    day: RollCallSessionDay
  ) => RollCallEvidenceRecord;
  onToggleDayUploadPanel: (evidenceKey: string) => void;
  onSetDragOverKey: (key: string | null) => void;
  onFilesAddedToDay: (
    row: RollCallClassRow,
    day: RollCallSessionDay,
    files: FileList | File[]
  ) => void;
  onPasteIntoDay: (
    row: RollCallClassRow,
    day: RollCallSessionDay,
    e: React.ClipboardEvent<HTMLDivElement>
  ) => void;
  onUpdateDayEvidence: (
    row: RollCallClassRow,
    day: RollCallSessionDay,
    updater: (current: RollCallEvidenceRecord) => RollCallEvidenceRecord
  ) => void;
  onOpenPasteModal: (row: RollCallClassRow, day: RollCallSessionDay) => void;
  onSaveDay: (row: RollCallClassRow, day: RollCallSessionDay) => void;
  onRequestDeleteDay: (row: RollCallClassRow, day: RollCallSessionDay) => void;
  onPreviewEmail: (mail: ExamEvidenceEmailItem) => void;
  onPreviewScreenshot: (shot: ExamEvidenceScreenshot) => void;
}

export const ClassDetailPanel: React.FC<ClassDetailPanelProps> = ({
  row,
  evidencesByKey,
  openUploadDayKeys,
  savingKeys,
  dragOverKey,
  dayErrors,
  dayNotices,
  emlInputRefs,
  imgInputRefs,
  buildEmptyEvidenceRecord,
  onToggleDayUploadPanel,
  onSetDragOverKey,
  onFilesAddedToDay,
  onPasteIntoDay,
  onUpdateDayEvidence,
  onOpenPasteModal,
  onSaveDay,
  onRequestDeleteDay,
  onPreviewEmail,
  onPreviewScreenshot,
}) => {
  const [dayFilter, setDayFilter] = useState<DayListFilter>('all');

  const classStats = useMemo(
    () => computeClassAttendanceStats(row, evidencesByKey),
    [row, evidencesByKey]
  );

  const visibleDays = useMemo(() => {
    if (dayFilter === 'all') return row.sessionDays;
    return row.sessionDays.filter((day) => {
      if (dayFilter === 'taken') return day.attendanceState === 'taken';
      if (dayFilter === 'uncounted') return day.attendanceState === 'uncounted';
      const ev = evidencesByKey[day.evidenceKey];
      if (dayFilter === 'proxy') return Boolean(ev && hasAnyRollCallEvidence(ev) && !ev.isStudentMarkup);
      return Boolean(ev && hasAnyRollCallEvidence(ev) && ev.isStudentMarkup);
    });
  }, [row.sessionDays, dayFilter, evidencesByKey]);

  const noDataPct =
    classStats.totalSlots > 0
      ? Math.max(
          0,
          100 -
            classStats.takenSlotPct -
            classStats.uncountedSlotPct -
            classStats.futureSlotPct
        )
      : 0;

  return (
    <div className="px-4 sm:px-6 py-5 border-t border-border-hairline bg-app-bg/70">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Class Statistics & Roll Call Summary */}
        <aside className="lg:col-span-4 xl:col-span-4 lg:sticky lg:top-4 space-y-4 min-w-0">
          <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline overflow-hidden">
            {/* Class Identity Header */}
            <div className="px-4 py-3.5 border-b border-border-hairline">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-brand-navy">
                  {row.subjectCode}
                  <span className="text-ink-muted font-normal mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-ink-primary">{row.className}</span>
                </span>
                <span className="text-[11px] font-mono text-ink-muted whitespace-nowrap shrink-0">
                  {row.termCode}
                </span>
              </div>
              <div className="text-[13px] font-semibold text-ink-primary leading-snug mt-1">
                {row.subjectName}
              </div>
              {row.courseLecturers.length > 0 && (
                <div className="text-[11px] text-ink-muted mt-1 truncate" title={row.courseLecturers.join(', ')}>
                  GV: {row.courseLecturers.join(', ')}
                </div>
              )}
            </div>

            {/* 2x2 Metric Grid separated cleanly with hairlines (single elevation depth) */}
            <div className="grid grid-cols-2 divide-x divide-y divide-border-hairline bg-surface">
              {/* Total Study Days */}
              <div className="p-4">
                <div className="text-[11px] font-medium text-ink-muted">Số ngày học</div>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="text-2xl font-bold font-mono tabular-nums tracking-tight text-ink-primary">
                    {classStats.totalDays}
                  </span>
                  <span className="text-[11px] text-ink-muted">ngày</span>
                </div>
                <div className="mt-1 text-[11px] text-ink-secondary font-mono tabular-nums">
                  {classStats.takenDays} đã ĐD
                  {classStats.uncountedDays > 0 && (
                    <span className="text-status-warning font-semibold">
                      {' '}· {classStats.uncountedDays} thiếu
                    </span>
                  )}
                </div>
              </div>

              {/* Total Slots */}
              <div className="p-4">
                <div className="text-[11px] font-medium text-ink-muted">Tổng số slot</div>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="text-2xl font-bold font-mono tabular-nums tracking-tight text-brand-navy">
                    {classStats.totalSlots}
                  </span>
                  <span className="text-[11px] text-ink-muted">slots</span>
                </div>
                <div className="mt-1 text-[11px] text-ink-secondary font-mono tabular-nums">
                  {classStats.takenSlots}/{classStats.totalSlots} đã điểm danh
                </div>
              </div>

              {/* Proxy Sessions Count */}
              <div className="p-4">
                <div className="text-[11px] font-medium text-ink-muted">Điểm danh hộ</div>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span
                    className={`text-2xl font-bold font-mono tabular-nums tracking-tight ${
                      classStats.proxyDays > 0 ? 'text-status-completed' : 'text-ink-primary'
                    }`}
                  >
                    {classStats.proxyDays}
                  </span>
                  <span className="text-[11px] text-ink-muted">ngày</span>
                </div>
                <div className="mt-1 text-[11px] text-ink-secondary font-mono tabular-nums">
                  {classStats.proxySlots} slots · {classStats.proxyEmails} mail ·{' '}
                  {classStats.proxyScreenshots} ảnh
                </div>
                {classStats.markupDays > 0 && (
                  <div className="mt-0.5 text-[11px] text-sky-700 font-semibold font-mono tabular-nums">
                    + {classStats.markupDays} mark-up SV ({classStats.markupSlots} slots)
                  </div>
                )}
              </div>

              {/* Proxy Percentage */}
              <div className="p-4">
                <div className="text-[11px] font-medium text-ink-muted">Tỷ lệ ĐD hộ</div>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span
                    className={`text-2xl font-bold font-mono tabular-nums tracking-tight ${
                      classStats.proxySlotPct > 0 ? 'text-status-completed' : 'text-ink-muted'
                    }`}
                  >
                    {formatPct(classStats.proxySlotPct)}
                  </span>
                  <span className="text-[11px] text-ink-muted">slot</span>
                </div>
                <div className="mt-1 text-[11px] text-ink-secondary font-mono tabular-nums">
                  {formatPct(classStats.proxyDayPct)} theo ngày học
                </div>
              </div>
            </div>

            {/* Attendance Distribution Progress */}
            <div className="px-4 py-3.5 border-t border-border-hairline space-y-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-ink-primary">Tiến độ điểm danh lớp</span>
                <span className="font-mono tabular-nums font-bold text-ink-primary">
                  {formatPct(classStats.takenSlotPct)}
                </span>
              </div>

              <div
                className="w-full h-2 rounded-full bg-surface-subtle overflow-hidden flex"
                role="img"
                aria-label={`Đã điểm danh ${formatPct(classStats.takenSlotPct)}, chưa điểm danh ${formatPct(classStats.uncountedSlotPct)}, sắp tới ${formatPct(classStats.futureSlotPct)}`}
              >
                {classStats.takenSlotPct > 0 && (
                  <div
                    style={{ width: `${classStats.takenSlotPct}%` }}
                    className="h-full bg-emerald-600 transition-all duration-200"
                    title={`Đã điểm danh: ${classStats.takenSlots} slot (${formatPct(classStats.takenSlotPct)})`}
                  />
                )}
                {classStats.uncountedSlotPct > 0 && (
                  <div
                    style={{ width: `${classStats.uncountedSlotPct}%` }}
                    className="h-full bg-amber-500 transition-all duration-200"
                    title={`Chưa điểm danh: ${classStats.uncountedSlots} slot (${formatPct(classStats.uncountedSlotPct)})`}
                  />
                )}
                {classStats.futureSlotPct > 0 && (
                  <div
                    style={{ width: `${classStats.futureSlotPct}%` }}
                    className="h-full bg-sky-400/75 transition-all duration-200"
                    title={`Lịch sắp tới: ${classStats.futureSlots} slot (${formatPct(classStats.futureSlotPct)})`}
                  />
                )}
                {noDataPct > 0 && (
                  <div
                    style={{ width: `${noDataPct}%` }}
                    className="h-full bg-slate-300"
                    title={`Chưa có dữ liệu: ${classStats.noDataSlots} slot`}
                  />
                )}
              </div>

              <div className="grid grid-cols-1 gap-1.5 text-[11px] pt-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                    <span className="w-2 h-2 rounded-[2px] bg-emerald-600 shrink-0" />
                    Đã điểm danh
                  </span>
                  <span className="font-mono tabular-nums text-ink-primary font-medium">
                    {classStats.takenDays} ngày · {classStats.takenSlots} slots
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                    <span className="w-2 h-2 rounded-[2px] bg-amber-500 shrink-0" />
                    Chưa điểm danh (quá hạn)
                  </span>
                  <span
                    className={`font-mono tabular-nums font-medium ${
                      classStats.uncountedDays > 0 ? 'text-status-warning font-semibold' : 'text-ink-muted'
                    }`}
                  >
                    {classStats.uncountedDays} ngày · {classStats.uncountedSlots} slots
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                    <span className="w-2 h-2 rounded-[2px] bg-sky-400 shrink-0" />
                    Lịch tương lai
                  </span>
                  <span className="font-mono tabular-nums text-ink-secondary font-medium">
                    {classStats.futureDays} ngày · {classStats.futureSlots} slots
                  </span>
                </div>
                {classStats.noDataDays > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                      <span className="w-2 h-2 rounded-[2px] bg-slate-300 shrink-0" />
                      Chưa có dữ liệu ĐD
                    </span>
                    <span className="font-mono tabular-nums text-ink-muted font-medium">
                      {classStats.noDataDays} ngày · {classStats.noDataSlots} slots
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Proxy Roll-Call Rate Bar */}
            <div className="px-4 py-3.5 border-t border-border-hairline bg-surface-subtle/40 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-ink-primary">Tỷ lệ buổi điểm danh hộ</span>
                <span
                  className={`font-mono tabular-nums font-bold ${
                    classStats.proxySlotPct > 0 ? 'text-status-completed' : 'text-ink-muted'
                  }`}
                >
                  {classStats.proxySlots}/{classStats.totalSlots} slots ({formatPct(classStats.proxySlotPct)})
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-border-hairline overflow-hidden">
                <div
                  style={{ width: `${Math.min(100, classStats.proxySlotPct)}%` }}
                  className="h-full bg-brand-navy transition-all duration-200"
                />
              </div>
              <div className="text-[11px] text-ink-muted flex items-center justify-between gap-2">
                <span>
                  {classStats.takenSlots > 0
                    ? `${formatPct(classStats.proxyOfTakenSlotPct)} trên tổng buổi đã ĐD`
                    : 'Chưa có buổi đã điểm danh'}
                </span>
                {classStats.dirtyDays > 0 && (
                  <span className="text-status-warning font-semibold whitespace-nowrap">
                    {classStats.dirtyDays} chưa lưu
                  </span>
                )}
              </div>
              {classStats.markupDays > 0 && (
                <div className="pt-1.5 border-t border-border-hairline/70 flex items-center justify-between gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 text-sky-800 font-medium">
                    <span className="w-2 h-2 rounded-[2px] bg-sky-400 shrink-0" />
                    Student mark-up (không tính ĐD hộ lớp)
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-sky-900">
                    {classStats.markupDays} ngày · {classStats.markupSlots} slots
                  </span>
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* RIGHT COLUMN: Session Day List */}
        <div className="lg:col-span-8 xl:col-span-8 min-w-0 space-y-3">
          {/* Toolbar above Session Day Table */}
          <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline px-4 py-2.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0 text-xs">
                <Calendar className="w-3.5 h-3.5 text-brand-red shrink-0" />
                <span className="font-semibold text-ink-primary whitespace-nowrap">
                  Danh sách ngày học
                </span>
                <span className="text-ink-muted font-mono tabular-nums text-[11px]">
                  · {visibleDays.length}/{classStats.totalDays} ngày
                </span>
              </div>

              <div
                className="inline-flex flex-wrap items-center gap-0.5 p-0.5 bg-surface-subtle rounded-[var(--radius-md)] border border-border-hairline"
                role="group"
                aria-label={`Lọc ngày học lớp ${row.className}`}
              >
                {(
                  [
                    { id: 'all', label: `Tất cả (${classStats.totalDays})` },
                    { id: 'taken', label: `Đã ĐD (${classStats.takenDays})` },
                    { id: 'uncounted', label: `Chưa ĐD (${classStats.uncountedDays})` },
                    { id: 'proxy', label: `ĐD hộ (${classStats.proxyDays})` },
                    { id: 'markup', label: `Mark-up (${classStats.markupDays})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDayFilter(tab.id)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-[var(--radius-sm)] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy/30 ${
                      dayFilter === tab.id
                        ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                        : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Color Meaning Legend */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t border-border-hairline/70 text-[11px] text-ink-secondary">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-[3px] bg-emerald-200 border border-emerald-400 shrink-0" />
                <span>
                  <strong className="font-semibold text-emerald-900">Xanh lá:</strong> Điểm danh hộ cả lớp
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-[3px] bg-sky-200 border border-sky-400 shrink-0" />
                <span>
                  <strong className="font-semibold text-sky-900">Xanh dương nhạt:</strong> Student mark-up (chỉ sửa ĐD cho SV, không tính là quên ĐD cả lớp)
                </span>
              </span>
            </div>
          </div>

          {row.sessionDays.length === 0 ? (
            <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline px-4 py-8 text-center text-xs text-ink-muted">
              Chưa có lịch buổi học nào trong bảng sched_list / attendance cho lớp này.
            </div>
          ) : visibleDays.length === 0 ? (
            <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline px-4 py-8 text-center space-y-2">
              <p className="text-xs text-ink-muted">
                Không có ngày học nào thuộc nhóm lọc đang chọn.
              </p>
              <Button variant="outline" size="sm" onClick={() => setDayFilter('all')}>
                Hiển thị tất cả ngày học
              </Button>
            </div>
          ) : (
            <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline overflow-x-auto">
              <table className="w-full text-[11.5px] text-left border-collapse">
                <thead className="bg-surface-subtle/80 border-b border-border-hairline text-ink-secondary font-semibold">
                  <tr>
                    <th className="py-2.5 px-3 w-11 text-center">STT</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Ngày học</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Slot</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Phòng</th>
                    <th className="py-2.5 px-3 min-w-[140px]">Giảng viên</th>
                    <th className="py-2.5 px-3 min-w-[150px]">Nội dung</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Trạng thái</th>
                    <th className="py-2.5 px-3 w-[155px] text-right whitespace-nowrap">
                      Điểm danh hộ
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline/70">
                  {visibleDays.map((day, dIdx) => {
                    const ev = evidencesByKey[day.evidenceKey] || buildEmptyEvidenceRecord(row, day);
                    const isDirty = Boolean(ev.isDirty);
                    const hasEv = hasAnyRollCallEvidence(ev);
                    const isStudentMarkup = Boolean(ev.isStudentMarkup);
                    const isMarkupRow = isStudentMarkup && (hasEv || isDirty);
                    const isUploadOpen = openUploadDayKeys.has(day.evidenceKey) || isDirty;
                    const isSaving = savingKeys.has(day.evidenceKey);
                    const isDragOver = dragOverKey === day.evidenceKey;
                    const totalAttachments = ev.emlItems.length + ev.screenshots.length;
                    const dayErr = dayErrors[day.evidenceKey];
                    const dayNotice = dayNotices[day.evidenceKey];

                    const statusColor =
                      day.attendanceState === 'taken'
                        ? 'text-status-completed'
                        : day.attendanceState === 'uncounted'
                        ? 'text-status-warning'
                        : day.attendanceState === 'future'
                        ? 'text-status-studying'
                        : 'text-ink-muted';

                    return (
                      <React.Fragment key={day.evidenceKey}>
                        <tr
                          className={`align-top transition-colors ${
                            isMarkupRow
                              ? isUploadOpen
                                ? 'bg-sky-100/75 hover:bg-sky-100'
                                : 'bg-sky-100/90 hover:bg-sky-200/70'
                              : hasEv
                              ? isUploadOpen
                                ? 'bg-emerald-100/75 hover:bg-emerald-100'
                                : 'bg-emerald-100/90 hover:bg-emerald-200/75'
                              : isUploadOpen
                              ? 'bg-brand-navy/[0.03]'
                              : 'hover:bg-surface-subtle/45'
                          }`}
                        >
                          <td className="py-2.5 px-3 text-center font-mono tabular-nums text-ink-muted">
                            {dIdx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums font-semibold text-ink-primary whitespace-nowrap">
                            {day.dayOfWeek ? `${day.dayOfWeek}, ` : ''}
                            {day.dateDisplay}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 font-mono font-semibold text-ink-primary">
                              <Clock className="w-3 h-3 text-ink-muted shrink-0" />
                              <span>{day.slotLabel}</span>
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-ink-secondary whitespace-nowrap">
                            {day.roomDisplay ? (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-ink-muted shrink-0" />
                                <span>{day.roomDisplay}</span>
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-ink-primary font-medium">
                            <span className="inline-flex items-center gap-1">
                              <User className="w-3 h-3 text-brand-navy shrink-0" />
                              <span>{day.lecturerDisplay}</span>
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-ink-secondary">
                            <div className="line-clamp-2" title={day.sessionTitleDisplay}>
                              {day.sessionTitleDisplay}
                            </div>
                            {day.sessionTitles.length > 1 && (
                              <div
                                className="text-[10px] text-ink-muted mt-0.5"
                                title={day.sessionTitles.join(' | ')}
                              >
                                +{day.sessionTitles.length - 1} buổi cùng ngày
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1 font-semibold ${statusColor}`}>
                              {day.attendanceState === 'taken' ? (
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                              ) : day.attendanceState === 'uncounted' ? (
                                <AlertCircle className="w-3 h-3 shrink-0" />
                              ) : null}
                              <span>{day.attendanceStatusLabel}</span>
                            </span>
                            {day.attendanceDetailHint && (
                              <div className="text-[10px] text-ink-muted mt-0.5 font-mono">
                                {day.attendanceDetailHint}
                              </div>
                            )}
                            {day.attendanceNote && (
                              <div className="text-[10px] text-ink-muted mt-0.5">
                                {day.attendanceNote}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <Button
                              variant={isUploadOpen ? 'navy' : 'outline'}
                              size="sm"
                              onClick={() => onToggleDayUploadPanel(day.evidenceKey)}
                              className={`whitespace-nowrap shrink-0 ${
                                isMarkupRow && !isUploadOpen
                                  ? 'border-sky-400 text-sky-900 bg-sky-200/80 hover:bg-sky-200'
                                  : hasEv && !isStudentMarkup && !isUploadOpen
                                  ? 'border-emerald-400 text-emerald-900 bg-emerald-200/80 hover:bg-emerald-200'
                                  : ''
                              }`}
                            >
                              <Mail className="w-3 h-3" />
                              <span>
                                {isMarkupRow
                                  ? totalAttachments > 0
                                    ? `Mark-up (${totalAttachments})`
                                    : hasEv
                                    ? 'Mark-up (Note)'
                                    : 'Mark-up'
                                  : totalAttachments > 0
                                  ? `ĐD hộ (${totalAttachments})`
                                  : hasEv
                                  ? 'ĐD hộ (Note)'
                                  : 'Điểm danh hộ'}
                              </span>
                              {isUploadOpen ? (
                                <ChevronDown className="w-3 h-3" />
                              ) : (
                                <ChevronRight className="w-3 h-3" />
                              )}
                            </Button>
                          </td>
                        </tr>

                        {/* Inline Upload / Evidence Drawer */}
                        {isUploadOpen && (
                          <tr className="bg-surface-subtle/40">
                            <td
                              colSpan={8}
                              className="px-4 py-3 border-t border-dashed border-border-hairline"
                            >
                              <div
                                onDragOver={(e) => {
                                  e.preventDefault();
                                  if (dragOverKey !== day.evidenceKey) {
                                    onSetDragOverKey(day.evidenceKey);
                                  }
                                }}
                                onDragLeave={() => {
                                  if (dragOverKey === day.evidenceKey) {
                                    onSetDragOverKey(null);
                                  }
                                }}
                                onDrop={(e) => {
                                  e.preventDefault();
                                  onSetDragOverKey(null);
                                  if (e.dataTransfer.files?.length) {
                                    onFilesAddedToDay(row, day, e.dataTransfer.files);
                                  }
                                }}
                                className={`rounded-[var(--radius-md)] border p-3.5 transition-colors space-y-2.5 bg-surface ${
                                  isDragOver
                                    ? 'border-brand-navy bg-brand-navy/5'
                                    : 'border-border-hairline'
                                }`}
                              >
                                <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-3">
                                  <div className="flex-1 space-y-2.5 min-w-0">
                                    {/* Controls Row */}
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <input
                                        ref={(el) => {
                                          emlInputRefs.current[day.evidenceKey] = el;
                                        }}
                                        type="file"
                                        accept=".eml,.msg,message/rfc822"
                                        multiple
                                        className="hidden"
                                        onChange={(e) => {
                                          if (e.target.files?.length) {
                                            onFilesAddedToDay(row, day, e.target.files);
                                            e.target.value = '';
                                          }
                                        }}
                                      />
                                      <input
                                        ref={(el) => {
                                          imgInputRefs.current[day.evidenceKey] = el;
                                        }}
                                        type="file"
                                        accept="image/*"
                                        multiple
                                        className="hidden"
                                        onChange={(e) => {
                                          if (e.target.files?.length) {
                                            onFilesAddedToDay(row, day, e.target.files);
                                            e.target.value = '';
                                          }
                                        }}
                                      />

                                      <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() =>
                                          emlInputRefs.current[day.evidenceKey]?.click()
                                        }
                                        title="Tải file Outlook .eml hoặc .msg từ máy"
                                        className="whitespace-nowrap shrink-0"
                                      >
                                        <Upload className="w-3 h-3 text-brand-navy" />
                                        <span>Upload .eml/.msg</span>
                                      </Button>

                                      <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => onOpenPasteModal(row, day)}
                                        title="Dán nội dung nguồn email .eml"
                                        className="whitespace-nowrap shrink-0"
                                      >
                                        <Mail className="w-3 h-3 text-ink-secondary" />
                                        <span>Paste .eml</span>
                                      </Button>

                                      <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() =>
                                          imgInputRefs.current[day.evidenceKey]?.click()
                                        }
                                        title="Chọn ảnh chụp màn hình từ máy"
                                        className="whitespace-nowrap shrink-0"
                                      >
                                        <ImagePlus className="w-3 h-3 text-emerald-700" />
                                        <span>Upload Ảnh</span>
                                      </Button>

                                      <div
                                        tabIndex={0}
                                        role="textbox"
                                        aria-label={`Dán screenshot hoặc email cho ngày ${day.dateDisplay}`}
                                        onPaste={(e) => onPasteIntoDay(row, day, e)}
                                        className="flex-1 min-w-[190px] px-2.5 py-1.5 rounded-[var(--radius-sm)] border border-dashed border-slate-300 bg-surface-subtle/50 text-[11px] text-ink-muted hover:border-brand-navy/60 focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/20 focus:outline-none flex items-center gap-1.5 cursor-text select-none"
                                        title="Click vào ô này rồi bấm Ctrl+V (hoặc Cmd+V) để dán ảnh screenshot / nội dung .eml / file từ clipboard"
                                      >
                                        <ClipboardPaste className="w-3.5 h-3.5 shrink-0 text-brand-navy" />
                                        <span className="truncate">
                                          Click &amp; Ctrl+V (ảnh / .eml)
                                        </span>
                                      </div>
                                    </div>

                                    {/* Attached Outlook Mail Items */}
                                    {ev.emlItems.length > 0 && (
                                      <div className="space-y-1.5">
                                        {ev.emlItems.map((mail) => (
                                          <div
                                            key={mail.id}
                                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[var(--radius-sm)] bg-surface-subtle/60 border border-border-hairline"
                                          >
                                            <button
                                              type="button"
                                              onClick={() => onPreviewEmail(mail)}
                                              className="flex items-center gap-2 min-w-0 text-left flex-1 cursor-pointer group"
                                              title="Xem nội dung email"
                                            >
                                              <Mail className="w-4 h-4 text-ink-muted shrink-0 group-hover:text-brand-navy" />
                                              <div className="min-w-0 flex-1">
                                                <div className="font-medium text-ink-primary truncate group-hover:text-brand-navy">
                                                  {mail.fileName || mail.subject}
                                                </div>
                                                <div className="text-[10px] text-ink-muted truncate">
                                                  {mail.fileType === 'msg'
                                                    ? 'Outlook Item (.msg)'
                                                    : 'Outlook Email (.eml)'}
                                                  {mail.from ? ` · ${mail.from}` : ''}
                                                  {mail.date ? ` · ${mail.date}` : ''}
                                                </div>
                                              </div>
                                            </button>

                                            <div className="flex items-center gap-1 shrink-0">
                                              <button
                                                type="button"
                                                onClick={() => onPreviewEmail(mail)}
                                                className="p-1 rounded hover:bg-surface text-ink-muted hover:text-ink-primary cursor-pointer"
                                                title="Xem trước nội dung"
                                              >
                                                <Eye className="w-3.5 h-3.5" />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => downloadEmailEvidenceItem(mail)}
                                                className="p-1 rounded hover:bg-surface text-ink-muted hover:text-brand-navy cursor-pointer"
                                                title="Tải file email về máy"
                                              >
                                                <Download className="w-3.5 h-3.5" />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  onUpdateDayEvidence(row, day, (curr) => ({
                                                    ...curr,
                                                    emlItems: curr.emlItems.filter(
                                                      (x) => x.id !== mail.id
                                                    ),
                                                  }))
                                                }
                                                className="p-1 rounded hover:bg-rose-50 text-ink-muted hover:text-status-failed cursor-pointer"
                                                title="Gỡ email này"
                                              >
                                                <Trash2 className="w-3.5 h-3.5" />
                                              </button>
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    )}

                                    {/* Attached Screenshots */}
                                    {ev.screenshots.length > 0 && (
                                      <div className="flex flex-wrap gap-2">
                                        {ev.screenshots.map((shot) => (
                                          <div
                                            key={shot.id}
                                            className="relative group rounded-[var(--radius-sm)] border border-border-hairline bg-surface overflow-hidden"
                                          >
                                            <button
                                              type="button"
                                              onClick={() => onPreviewScreenshot(shot)}
                                              className="block cursor-pointer"
                                              title={`Xem ảnh ${shot.fileName}`}
                                            >
                                              <img
                                                src={shot.dataUrl}
                                                alt={shot.fileName}
                                                className="h-14 w-22 object-cover block"
                                              />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                onUpdateDayEvidence(row, day, (curr) => ({
                                                  ...curr,
                                                  screenshots: curr.screenshots.filter(
                                                    (x) => x.id !== shot.id
                                                  ),
                                                }))
                                              }
                                              className="absolute top-1 right-1 p-0.5 rounded bg-slate-900/70 text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                                              title="Xóa ảnh này"
                                            >
                                              <Trash2 className="w-3 h-3" />
                                            </button>
                                          </div>
                                        ))}
                                      </div>
                                    )}

                                    {/* Notes input + Student mark-up checkbox */}
                                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                      <input
                                        type="text"
                                        value={ev.notes || ''}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          onUpdateDayEvidence(row, day, (curr) => ({
                                            ...curr,
                                            notes: val,
                                          }));
                                        }}
                                        placeholder={
                                          isStudentMarkup
                                            ? 'Ghi chú tên SV / lý do sửa điểm danh (tuỳ chọn)...'
                                            : 'Ghi chú ngày xin điểm danh hộ / lý do (tuỳ chọn)...'
                                        }
                                        className="flex-1 min-w-0 px-2.5 py-1.5 text-[11px] bg-surface border border-border-hairline rounded-[var(--radius-sm)] text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-1 focus:ring-brand-navy/35"
                                      />

                                      <label
                                        title="Đánh dấu nếu minh chứng này chỉ sửa điểm danh cho sinh viên cụ thể, không tính là giảng viên quên điểm danh cả lớp"
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[var(--radius-sm)] border text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer select-none transition-colors ${
                                          isStudentMarkup
                                            ? 'bg-sky-100 border-sky-400 text-sky-900'
                                            : 'bg-surface border-border-hairline text-ink-secondary hover:bg-surface-subtle'
                                        }`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={isStudentMarkup}
                                          onChange={(e) => {
                                            const checked = e.target.checked;
                                            onUpdateDayEvidence(row, day, (curr) => ({
                                              ...curr,
                                              isStudentMarkup: checked,
                                            }));
                                          }}
                                          className="w-3.5 h-3.5 rounded accent-sky-600 cursor-pointer"
                                        />
                                        <span>Student mark-up</span>
                                      </label>
                                    </div>

                                    {dayNotice && (
                                      <div className="text-[11px] text-brand-navy font-medium">
                                        {dayNotice}
                                      </div>
                                    )}
                                    {dayErr && (
                                      <div className="text-[11px] text-status-failed font-medium">
                                        {dayErr}
                                      </div>
                                    )}
                                  </div>

                                  {/* Save / Clear controls */}
                                  <div className="flex xl:flex-col items-center xl:items-end justify-end gap-1.5 shrink-0 xl:w-[120px]">
                                    <Button
                                      variant={isDirty ? 'primary' : 'outline'}
                                      size="sm"
                                      loading={isSaving}
                                      onClick={() => onSaveDay(row, day)}
                                      className="xl:w-full justify-center whitespace-nowrap shrink-0"
                                    >
                                      {isSaving ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <Save className="w-3.5 h-3.5" />
                                      )}
                                      <span>{isDirty ? 'Save*' : 'Save'}</span>
                                    </Button>

                                    {hasEv && (
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => onRequestDeleteDay(row, day)}
                                        className="xl:w-full justify-center text-ink-muted hover:text-status-failed whitespace-nowrap shrink-0"
                                        title="Xóa toàn bộ minh chứng của ngày này"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <span>Clear</span>
                                      </Button>
                                    )}

                                    <div className="text-[10px] text-ink-muted text-right leading-tight tabular-nums">
                                      {isDirty ? (
                                        <span className="text-status-warning font-semibold">
                                          Chưa lưu DB
                                        </span>
                                      ) : ev.updatedAt ? (
                                        <span className="text-status-completed font-medium">
                                          Đã lưu ·{' '}
                                          {new Date(ev.updatedAt).toLocaleDateString('vi-VN')}
                                        </span>
                                      ) : (
                                        <span>Chưa có dữ liệu</span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
