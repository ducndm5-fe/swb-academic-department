import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  Download,
  Loader2,
  AlertCircle,
  Check,
} from 'lucide-react';
import { CourseInfo, CurrentTermInfo, MinorUnitRow, SheetMapping } from '../../types';
import { Button, ModalShell, EmptyState } from '../ui';
import {
  deleteMinorUnit,
  exportSingleTabToExcel,
  upsertMinorUnit,
} from '../../services/courseSequenceService';
import {
  buildMinorsCatalogFromRows,
  buildSequenceScheduleIndex,
  resolveMinorPhasingLifecycle,
} from '../../utils/minorRules';

interface MinorTabProps {
  minorRows: MinorUnitRow[];
  courseCatalog: Map<string, CourseInfo>;
  sequenceSheets?: Map<string, SheetMapping>;
  currentTermInfo?: CurrentTermInfo;
  onMinorRowsChange: (nextRows: MinorUnitRow[]) => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
  hasMinorTable: boolean;
}

const EMPTY_MINOR_ROW: MinorUnitRow = {
  minor_code: 'MN-',
  minor_name: '',
  unit_code: '',
  unit_name: '',
  role: 'Required',
  cps: 12.5,
  requisites: '',
  status: 'Active',
  path_bus: true,
  path_non_bus: true,
  note: '',
};

export const MinorTab: React.FC<MinorTabProps> = ({
  minorRows,
  courseCatalog,
  sequenceSheets,
  currentTermInfo,
  onMinorRowsChange,
  onNotify,
  hasMinorTable,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [minorFilter, setMinorFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingKey, setEditingKey] = useState<{ minor_code: string; unit_code: string } | null>(null);
  const [form, setForm] = useState<MinorUnitRow>(EMPTY_MINOR_ROW);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<MinorUnitRow | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const scheduleIndex = useMemo(
    () => buildSequenceScheduleIndex(sequenceSheets, currentTermInfo),
    [sequenceSheets, currentTermInfo]
  );

  const replacesByUnitKey = useMemo(() => {
    const map = new Map<string, string>();
    const catalog = buildMinorsCatalogFromRows(minorRows);
    for (const minor of catalog) {
      for (const c of minor.courses) {
        if (c.replacesCode) {
          map.set(`${minor.code}::${c.code}`.toUpperCase(), c.replacesCode);
        }
      }
    }
    return map;
  }, [minorRows]);

  const minorPrograms = useMemo(() => {
    const map = new Map<string, { code: string; name: string; count: number }>();
    for (const r of minorRows) {
      const existing = map.get(r.minor_code);
      if (existing) {
        existing.count++;
        if (!existing.name && r.minor_name) existing.name = r.minor_name;
      } else {
        map.set(r.minor_code, {
          code: r.minor_code,
          name: r.minor_name || r.minor_code,
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.code.localeCompare(b.code));
  }, [minorRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return minorRows.filter((r) => {
      if (minorFilter !== 'ALL' && r.minor_code !== minorFilter) return false;
      if (statusFilter !== 'ALL' && r.status.toLowerCase() !== statusFilter.toLowerCase()) return false;
      if (!q) return true;
      return (
        r.minor_code.toLowerCase().includes(q) ||
        r.minor_name.toLowerCase().includes(q) ||
        r.unit_code.toLowerCase().includes(q) ||
        r.unit_name.toLowerCase().includes(q) ||
        r.role.toLowerCase().includes(q) ||
        r.note.toLowerCase().includes(q)
      );
    });
  }, [minorRows, minorFilter, statusFilter, searchQuery]);

  const openAddModal = () => {
    setEditingKey(null);
    const selectedMinor = minorFilter !== 'ALL'
      ? minorPrograms.find((m) => m.code === minorFilter)
      : undefined;
    setForm({
      ...EMPTY_MINOR_ROW,
      minor_code: selectedMinor?.code || 'MN-',
      minor_name: selectedMinor?.name || '',
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (row: MinorUnitRow) => {
    setEditingKey({ minor_code: row.minor_code, unit_code: row.unit_code });
    setForm({ ...row });
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const mc = form.minor_code.trim().toUpperCase();
    const uc = form.unit_code.trim().toUpperCase();
    if (!mc || !uc) {
      setFormError('Vui lòng nhập đầy đủ Minor Code và Unit Code.');
      return;
    }

    const catalogMatch = courseCatalog.get(uc);
    const cleaned: MinorUnitRow = {
      ...form,
      minor_code: mc,
      minor_name: form.minor_name.trim() || mc,
      unit_code: uc,
      unit_name: form.unit_name.trim() || catalogMatch?.name || uc,
      role: form.role.trim() || 'Required',
      cps: Number(form.cps) || catalogMatch?.cps || 12.5,
      requisites: form.requisites.trim(),
      status: form.status.trim() || 'Active',
      note: form.note.trim(),
    };

    const existingIdx = minorRows.findIndex(
      (r) =>
        r.minor_code === (editingKey?.minor_code ?? mc) &&
        r.unit_code === (editingKey?.unit_code ?? uc)
    );
    const sortOrder = existingIdx >= 0 ? existingIdx + 1 : minorRows.length + 1;

    setIsSaving(true);
    setFormError(null);
    const res = await upsertMinorUnit(cleaned, sortOrder);
    setIsSaving(false);

    if (!res.success) {
      setFormError(res.error || 'Không thể lưu vào Supabase.');
      return;
    }

    const nextRows = [...minorRows];
    if (existingIdx >= 0) {
      nextRows[existingIdx] = cleaned;
    } else {
      nextRows.push(cleaned);
    }
    onMinorRowsChange(nextRows);
    setIsModalOpen(false);
    onNotify(
      editingKey
        ? `Đã cập nhật ${mc} / ${uc} trên Supabase.`
        : `Đã thêm ${uc} vào Minor ${mc} trên Supabase.`,
      'success'
    );
  };

  const togglePathFlag = async (row: MinorUnitRow, field: 'path_bus' | 'path_non_bus') => {
    const updated: MinorUnitRow = { ...row, [field]: !row[field] };
    const idx = minorRows.findIndex(
      (r) => r.minor_code === row.minor_code && r.unit_code === row.unit_code
    );
    const res = await upsertMinorUnit(updated, idx >= 0 ? idx + 1 : 0);
    if (!res.success) {
      onNotify(res.error || 'Không thể cập nhật lộ trình Minor.', 'error');
      return;
    }
    const nextRows = [...minorRows];
    if (idx >= 0) nextRows[idx] = updated;
    onMinorRowsChange(nextRows);
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setIsDeleting(true);
    const res = await deleteMinorUnit(confirmDelete.minor_code, confirmDelete.unit_code);
    setIsDeleting(false);

    if (!res.success) {
      onNotify(`Lỗi xóa ${confirmDelete.unit_code}: ${res.error}`, 'error');
      setConfirmDelete(null);
      return;
    }

    const nextRows = minorRows.filter(
      (r) => !(r.minor_code === confirmDelete.minor_code && r.unit_code === confirmDelete.unit_code)
    );
    onMinorRowsChange(nextRows);
    onNotify(`Đã xóa ${confirmDelete.unit_code} khỏi Minor ${confirmDelete.minor_code}.`, 'success');
    setConfirmDelete(null);
  };

  return (
    <div className="space-y-4">
      {!hasMinorTable && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-[var(--radius-lg)] bg-amber-50/80 border border-amber-200 text-xs text-amber-900">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <span>
            Chưa phát hiện bảng <code className="font-mono font-semibold">public.minor_units</code> trên Supabase.
            Hiện dữ liệu Minor đang hiển thị tạm từ file Excel mẫu — hãy chạy file{' '}
            <code className="font-mono font-semibold">supabase/course_sequence.sql</code> rồi bấm{' '}
            <strong>Nạp mẫu từ file gốc</strong> để lưu hẳn vào Supabase.
          </span>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="relative flex-1 min-w-[220px] max-w-[340px]">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã Minor, mã môn, vai trò, ghi chú..."
              className="w-full h-9 pl-9 pr-3 text-xs sm:text-[13px] bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600"
            />
          </div>

          <select
            value={minorFilter}
            onChange={(e) => setMinorFilter(e.target.value)}
            aria-label="Filter by minor program"
            className="h-9 px-2.5 text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
          >
            <option value="ALL">Tất cả Minor ({minorPrograms.length})</option>
            {minorPrograms.map((m) => (
              <option key={m.code} value={m.code}>
                {m.code} — {m.name} ({m.count})
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="h-9 px-2.5 text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
          >
            <option value="ALL">Mọi trạng thái</option>
            <option value="Active">Active</option>
            <option value="Replacement">Replacement</option>
            <option value="Phasing out">Phasing out</option>
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-ink-muted font-mono tabular-nums mr-1 whitespace-nowrap">
            {filteredRows.length} / {minorRows.length} dòng
          </span>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => exportSingleTabToExcel('minor', { minorRows })}
            disabled={minorRows.length === 0}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Xuất Excel</span>
          </Button>
          <Button variant="primary" size="sm" onClick={openAddModal}>
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm môn Minor</span>
          </Button>
        </div>
      </div>

      {/* Table */}
      {minorRows.length === 0 ? (
        <EmptyState
          title="Chưa có dữ liệu Minor"
          description="Nhấn Import Excel hoặc Nạp mẫu từ file gốc ở phía trên để đồng bộ sheet Minor vào Supabase."
          action={
            <Button variant="primary" size="sm" onClick={openAddModal}>
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm dòng Minor đầu tiên</span>
            </Button>
          }
        />
      ) : (
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] overflow-hidden">
          <div className="overflow-x-auto max-h-[620px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
              <thead className="sticky top-0 z-10 bg-surface-subtle border-b border-border-hairline text-ink-secondary">
                <tr>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap min-w-[160px]">Minor</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap w-[105px]">Unit Code</th>
                  <th className="py-2.5 px-3 font-semibold min-w-[200px]">Tên môn</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap min-w-[130px]">Role</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-right w-[60px]">CPS</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap w-[105px]">Trạng thái</th>
                  <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap text-center w-[62px]">BUS</th>
                  <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap text-center w-[76px]">Non-BUS</th>
                  <th className="py-2.5 px-3 font-semibold min-w-[190px]">Requisites / Ghi chú</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-right w-[84px]">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline/70">
                {filteredRows.map((row) => {
                  const statusLower = row.status.toLowerCase();
                  const lifecycle = resolveMinorPhasingLifecycle(
                    row.unit_code,
                    row.status,
                    scheduleIndex
                  );
                  const replacesCode = replacesByUnitKey.get(
                    `${row.minor_code}::${row.unit_code}`.toUpperCase()
                  );
                  const replacedLegacyLifecycle =
                    statusLower === 'replacement' && replacesCode
                      ? resolveMinorPhasingLifecycle(replacesCode, 'Phasing out', scheduleIndex)
                      : null;
                  const isReplacementDeferred =
                    statusLower === 'replacement' &&
                    replacedLegacyLifecycle?.state === 'active_transition';

                  const statusTone =
                    statusLower === 'phasing out'
                      ? lifecycle.state === 'phased_out'
                        ? 'text-slate-600'
                        : 'text-amber-700'
                      : isReplacementDeferred
                      ? 'text-slate-500'
                      : statusLower === 'replacement'
                      ? 'text-sky-700'
                      : 'text-emerald-700';

                  return (
                    <tr
                      key={`${row.minor_code}::${row.unit_code}`}
                      className={`hover:bg-surface-subtle/60 transition-colors ${
                        lifecycle.state === 'phased_out'
                          ? 'bg-slate-50/70'
                          : isReplacementDeferred
                          ? 'bg-slate-100/75 text-slate-500'
                          : ''
                      }`}
                    >
                      <td className="py-2.5 px-3">
                        <div
                          className={`font-mono font-semibold whitespace-nowrap ${
                            isReplacementDeferred ? 'text-slate-500' : 'text-ink-primary'
                          }`}
                        >
                          {row.minor_code}
                        </div>
                        <div className="text-[11px] text-ink-muted truncate max-w-[180px]">
                          {row.minor_name}
                        </div>
                      </td>
                      <td
                        className={`py-2.5 px-3 font-mono font-semibold whitespace-nowrap ${
                          lifecycle.state === 'phased_out'
                            ? 'text-slate-500 line-through decoration-slate-400'
                            : isReplacementDeferred
                            ? 'text-slate-500'
                            : 'text-ink-primary'
                        }`}
                      >
                        {row.unit_code}
                      </td>
                      <td
                        className={`py-2.5 px-3 leading-snug ${
                          isReplacementDeferred ? 'text-slate-500' : 'text-ink-primary'
                        }`}
                      >
                        {row.unit_name}
                      </td>
                      <td className={`py-2.5 px-3 ${isReplacementDeferred ? 'text-slate-400' : 'text-ink-secondary'}`}>
                        {row.role}
                      </td>
                      <td
                        className={`py-2.5 px-3 font-mono tabular-nums text-right whitespace-nowrap ${
                          isReplacementDeferred ? 'text-slate-400' : 'text-ink-primary'
                        }`}
                      >
                        {row.cps}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className={`font-medium ${statusTone}`}>
                          {isReplacementDeferred ? 'Chờ thay thế' : row.status}
                        </div>
                        {lifecycle.state === 'active_transition' && lifecycle.lastScheduledTerm && (
                          <div className="text-[10px] font-mono text-amber-700 mt-0.5">
                            Còn mở đến {lifecycle.lastScheduledTerm}
                          </div>
                        )}
                        {isReplacementDeferred && replacedLegacyLifecycle?.lastScheduledTerm && (
                          <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                            Sau {replacedLegacyLifecycle.lastScheduledTerm} ({replacesCode})
                          </div>
                        )}
                        {lifecycle.state === 'phased_out' && lifecycle.lastScheduledTerm && (
                          <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                            Đã tắt (cuối: {lifecycle.lastScheduledTerm})
                          </div>
                        )}
                        {lifecycle.state === 'unmapped' && (
                          <div className="text-[10px] text-ink-muted mt-0.5">
                            Theo lịch mở thực tế
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => togglePathFlag(row, 'path_bus')}
                          title={row.path_bus ? 'Đang bật cho SV BUS (bấm để tắt)' : 'Đang tắt cho SV BUS (bấm để bật)'}
                          className={`w-6 h-6 inline-flex items-center justify-center rounded-[var(--radius-sm)] border transition-colors ${
                            row.path_bus
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-surface border-border-hairline text-transparent hover:border-emerald-400'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </td>
                      <td className="py-2.5 px-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => togglePathFlag(row, 'path_non_bus')}
                          title={row.path_non_bus ? 'Đang bật cho SV Non-BUS (bấm để tắt)' : 'Đang tắt cho SV Non-BUS (bấm để bật)'}
                          className={`w-6 h-6 inline-flex items-center justify-center rounded-[var(--radius-sm)] border transition-colors ${
                            row.path_non_bus
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-surface border-border-hairline text-transparent hover:border-emerald-400'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-[12px]">
                        {row.requisites && (
                          <div className="font-mono text-ink-primary leading-snug">{row.requisites}</div>
                        )}
                        {row.note && (
                          <div className="text-[11px] text-ink-muted leading-snug mt-0.5">{row.note}</div>
                        )}
                        {!row.requisites && !row.note && (
                          <span className="text-ink-muted">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(row)}
                            title={`Sửa ${row.minor_code} / ${row.unit_code}`}
                            className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-emerald-700 hover:bg-emerald-50 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(row)}
                            title={`Xóa ${row.unit_code}`}
                            className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-brand-red hover:bg-rose-50 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Modal */}
      <ModalShell
        isOpen={isModalOpen}
        onClose={() => !isSaving && setIsModalOpen(false)}
        title={
          editingKey
            ? `Sửa ${editingKey.minor_code} / ${editingKey.unit_code}`
            : 'Thêm môn vào Minor'
        }
        subtitle="Lưu trực tiếp vào bảng public.minor_units trên Supabase và cập nhật quy tắc xét Minor."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="px-3 py-2 rounded-[var(--radius-md)] bg-rose-50 border border-rose-200 text-xs text-brand-red">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Minor Code <span className="text-brand-red">*</span>
              </label>
              <input
                type="text"
                value={form.minor_code}
                disabled={Boolean(editingKey)}
                onChange={(e) => setForm((p) => ({ ...p, minor_code: e.target.value.toUpperCase() }))}
                placeholder="MN-DIGMKT"
                className="w-full h-9 px-3 text-sm font-mono bg-surface border border-border-hairline rounded-[var(--radius-md)] disabled:bg-surface-subtle focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Minor Name
              </label>
              <input
                type="text"
                value={form.minor_name}
                onChange={(e) => setForm((p) => ({ ...p, minor_name: e.target.value }))}
                placeholder="Digital Marketing Minor"
                className="w-full h-9 px-3 text-sm bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Unit Code <span className="text-brand-red">*</span>
              </label>
              <input
                type="text"
                value={form.unit_code}
                disabled={Boolean(editingKey)}
                onChange={(e) => {
                  const uc = e.target.value.toUpperCase();
                  const cat = courseCatalog.get(uc);
                  setForm((p) => ({
                    ...p,
                    unit_code: uc,
                    unit_name: p.unit_name || cat?.name || '',
                    cps: cat?.cps ?? p.cps,
                  }));
                }}
                placeholder="MKT20033"
                className="w-full h-9 px-3 text-sm font-mono bg-surface border border-border-hairline rounded-[var(--radius-md)] disabled:bg-surface-subtle focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Unit Name
              </label>
              <input
                type="text"
                value={form.unit_name}
                onChange={(e) => setForm((p) => ({ ...p, unit_name: e.target.value }))}
                placeholder="Marketing Research and Insights"
                className="w-full h-9 px-3 text-sm bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Role</label>
              <select
                value={form.role}
                onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
                className="w-full h-9 px-3 text-sm bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
              >
                <option value="Required">Required</option>
                <option value="BUS-required alternative">BUS-required alternative</option>
                <option value="Alternative">Alternative</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                className="w-full h-9 px-3 text-sm bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
              >
                <option value="Active">Active</option>
                <option value="Replacement">Replacement</option>
                <option value="Phasing out">Phasing out</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">CPS</label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={form.cps}
                onChange={(e) => setForm((p) => ({ ...p, cps: parseFloat(e.target.value) || 0 }))}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
              />
            </div>
          </div>

          <div className="flex items-center gap-6 py-1">
            <label className="inline-flex items-center gap-2 text-xs text-ink-primary cursor-pointer">
              <input
                type="checkbox"
                checked={form.path_bus}
                onChange={(e) => setForm((p) => ({ ...p, path_bus: e.target.checked }))}
                className="rounded border-border-hairline accent-emerald-600"
              />
              <span>Áp dụng cho SV Business (path_bus)</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-ink-primary cursor-pointer">
              <input
                type="checkbox"
                checked={form.path_non_bus}
                onChange={(e) => setForm((p) => ({ ...p, path_non_bus: e.target.checked }))}
                className="rounded border-border-hairline accent-emerald-600"
              />
              <span>Áp dụng cho SV Non-BUS (path_non_bus)</span>
            </label>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Requisites
            </label>
            <input
              type="text"
              value={form.requisites}
              onChange={(e) => setForm((p) => ({ ...p, requisites: e.target.value }))}
              placeholder="Để trống nếu dùng theo Subject List, hoặc nhập (P) ..."
              className="w-full h-9 px-3 text-sm font-mono bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Ghi chú (vd: Replaces MKT20019...)
            </label>
            <input
              type="text"
              value={form.note}
              onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
              placeholder="Ghi chú thay thế hoặc quy tắc chọn môn"
              className="w-full h-9 px-3 text-sm bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border-hairline">
            <Button type="button" variant="secondary" size="sm" onClick={() => setIsModalOpen(false)} disabled={isSaving}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={isSaving}>
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{editingKey ? 'Lưu thay đổi' : 'Thêm môn Minor'}</span>
            </Button>
          </div>
        </form>
      </ModalShell>

      {/* Confirm Delete */}
      <ModalShell
        isOpen={Boolean(confirmDelete)}
        onClose={() => !isDeleting && setConfirmDelete(null)}
        title={`Xóa ${confirmDelete?.unit_code} khỏi ${confirmDelete?.minor_code}?`}
        subtitle="Xóa trực tiếp dòng này khỏi bảng public.minor_units trên Supabase."
        maxWidthClass="max-w-md"
      >
        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(null)} disabled={isDeleting}>
            Hủy
          </Button>
          <Button variant="danger" size="sm" onClick={handleDelete} disabled={isDeleting}>
            {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Xác nhận xóa</span>
          </Button>
        </div>
      </ModalShell>
    </div>
  );
};
