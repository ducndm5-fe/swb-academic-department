import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Lock,
  Save,
  Search,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import {
  GCED_POSITION_MAP,
  GCED_POSITION_OPTIONS,
  GcedLecturerOverviewRow,
  GcedLecturerRoleRecord,
  GcedPayrollCycle,
  GcedPositionType,
  GcedTermOption,
} from '../../types/gcedAdmin';
import { formatHours } from '../../services/gcedAdminService';
import { Button, SectionCard } from '../ui';

type RoleFilter = 'all' | GcedPositionType | 'enforced' | 'locked' | 'active';

interface GcedRolesQuotaTabProps {
  rows: GcedLecturerOverviewRow[];
  cycle: GcedPayrollCycle;
  termCode: string;
  terms: GcedTermOption[];
  onSaveRole: (record: GcedLecturerRoleRecord) => Promise<void>;
  onSaveAllRoles: (records: GcedLecturerRoleRecord[]) => Promise<void>;
  onCopyFromTerm: (sourceTermCode: string) => Promise<void>;
  tableExists: boolean;
  rolesTermScoped: boolean;
}

export const GcedRolesQuotaTab: React.FC<GcedRolesQuotaTabProps> = ({
  rows,
  cycle,
  termCode,
  terms,
  onSaveRole,
  onSaveAllRoles,
  onCopyFromTerm,
  tableExists,
  rolesTermScoped,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<RoleFilter>('all');
  const [drafts, setDrafts] = useState<Record<string, GcedLecturerRoleRecord>>({});
  const [savingUser, setSavingUser] = useState<string | null>(null);
  const [isSavingAll, setIsSavingAll] = useState(false);
  const [isCopying, setIsCopying] = useState(false);

  const otherTerms = useMemo(
    () => terms.filter((t) => t.termCode !== termCode),
    [terms, termCode]
  );
  const [copySourceTerm, setCopySourceTerm] = useState<string>(otherTerms[0]?.termCode || '');

  useEffect(() => {
    setDrafts({});
    if (!otherTerms.some((t) => t.termCode === copySourceTerm)) {
      setCopySourceTerm(otherTerms[0]?.termCode || '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [termCode]);

  const getCurrentRole = (row: GcedLecturerOverviewRow): GcedLecturerRoleRecord => {
    return drafts[row.profile.localUser] || row.role;
  };

  const isDirty = (row: GcedLecturerOverviewRow): boolean => {
    const d = drafts[row.profile.localUser];
    if (!d) return false;
    return (
      d.position !== row.role.position ||
      d.require_cod_tutor_hours !== row.role.require_cod_tutor_hours ||
      Number(d.min_required_hours) !== Number(row.role.min_required_hours) ||
      (d.notes || '') !== (row.role.notes || '')
    );
  };

  const dirtyRows = useMemo(() => rows.filter(isDirty), [rows, drafts]);

  const updateDraft = (row: GcedLecturerOverviewRow, patch: Partial<GcedLecturerRoleRecord>) => {
    const base = getCurrentRole(row);
    setDrafts((prev) => ({
      ...prev,
      [row.profile.localUser]: {
        ...base,
        ...patch,
        term_code: termCode,
        lecturer_user: row.profile.localUser,
        lecturer_name: row.profile.fullName,
        lecturer_email: row.profile.emailFpt || row.profile.email || null,
      },
    }));
  };

  const handleCopyFromPreviousTerm = async () => {
    if (!copySourceTerm) return;
    setIsCopying(true);
    try {
      await onCopyFromTerm(copySourceTerm);
      setDrafts({});
    } finally {
      setIsCopying(false);
    }
  };

  const handlePositionChange = (row: GcedLecturerOverviewRow, nextPos: GcedPositionType) => {
    const meta = GCED_POSITION_MAP[nextPos];
    updateDraft(row, {
      position: nextPos,
      require_cod_tutor_hours: meta.defaultRequireHours,
      min_required_hours: meta.defaultMinHours,
    });
  };

  const handleSaveOne = async (row: GcedLecturerOverviewRow) => {
    const rec = getCurrentRole(row);
    setSavingUser(row.profile.localUser);
    try {
      await onSaveRole(rec);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[row.profile.localUser];
        return next;
      });
    } finally {
      setSavingUser(null);
    }
  };

  const handleSaveAll = async () => {
    if (dirtyRows.length === 0) return;
    setIsSavingAll(true);
    try {
      await onSaveAllRoles(dirtyRows.map((r) => getCurrentRole(r)));
      setDrafts({});
    } finally {
      setIsSavingAll(false);
    }
  };

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      const cur = getCurrentRole(row);
      if (filter === 'active' && !row.profile.isActiveInTerm) return false;
      if (filter === 'enforced' && !cur.require_cod_tutor_hours) return false;
      if (filter === 'locked') {
        const minH = cur.require_cod_tutor_hours ? Math.max(0, Number(cur.min_required_hours) || 8) : 0;
        if (!cur.require_cod_tutor_hours || row.cycleCombinedHours >= minH) return false;
      }
      if (
        ['programme_head', 'unit_chair', 'lecturer', 'coordinator', 'tutor'].includes(filter) &&
        cur.position !== filter
      ) {
        return false;
      }
      if (!q) return true;
      return [row.profile.fullName, row.profile.displayHandle, row.profile.emailFpt, row.profile.major]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [rows, drafts, filter, search]);

  return (
    <div className="space-y-4">
      {/* Rule Explainer */}
      <div className="bg-[#eef4ff]/80 border border-[#c8dafc] rounded-[var(--radius-lg)] px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-[#002D72]">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="text-xs leading-relaxed">
            <strong>Phân quyền theo học kỳ ({termCode}):</strong> Chức vụ chỉ có hiệu lực trong
            học kỳ đang chọn (kỳ này làm Unit Chair không tự động áp sang kỳ trước/sau).{' '}
            <strong>Unit Chair</strong> mặc định ràng{' '}
            <strong className="font-mono">8h (COD + Tutoring)</strong> trong chu kỳ{' '}
            <span className="font-mono">{cycle.shortLabel}</span> mới mở khóa báo cáo.{' '}
            <strong>Programme Head</strong> là chức vụ hiển thị và <strong>không bị ràng 8h</strong>.
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {otherTerms.length > 0 && (
            <div className="flex items-center gap-1.5 bg-white border border-[#c8dafc] rounded-[var(--radius-sm)] p-1">
              <select
                aria-label="Chọn kỳ nguồn để sao chép chức vụ"
                value={copySourceTerm}
                onChange={(e) => setCopySourceTerm(e.target.value)}
                className="h-6 px-1.5 text-[11px] font-semibold text-ink-primary bg-transparent focus:outline-none cursor-pointer"
              >
                {otherTerms.map((t) => (
                  <option key={t.termCode} value={t.termCode}>
                    Từ kỳ {t.termCode}
                  </option>
                ))}
              </select>
              <Button
                variant="outline"
                size="sm"
                loading={isCopying}
                disabled={!copySourceTerm || isCopying}
                onClick={handleCopyFromPreviousTerm}
                className="whitespace-nowrap py-1 h-6 text-[10.5px]"
              >
                <Copy className="w-3 h-3" />
                <span>Chép sang {termCode}</span>
              </Button>
            </div>
          )}

          {(!tableExists || !rolesTermScoped) && (
            <span className="text-[11px] font-semibold text-amber-800 bg-amber-100 border border-amber-300 rounded-[var(--radius-sm)] px-2.5 py-1 whitespace-nowrap shrink-0">
              {!tableExists
                ? 'Lưu tạm local (thiếu bảng DB)'
                : 'Cần chạy SQL thêm cột term_code'}
            </span>
          )}
        </div>
      </div>

      <SectionCard padding="none" className="overflow-hidden">
        {/* Filter Bar */}
        <div className="p-4 border-b border-border-hairline flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Tất cả' },
                { id: 'programme_head', label: 'Programme Head' },
                { id: 'unit_chair', label: 'Unit Chair' },
                { id: 'lecturer', label: 'Lecturer' },
                { id: 'coordinator', label: 'Coordinator' },
                { id: 'tutor', label: 'Tutor' },
                { id: 'enforced', label: 'Đang ràng giờ' },
                { id: 'locked', label: 'Chưa đủ giờ' },
                { id: 'active', label: 'Dạy kỳ này' },
              ] as Array<{ id: RoleFilter; label: string }>
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilter(btn.id)}
                className={`px-2.5 py-1.5 rounded-[var(--radius-sm)] text-[11px] font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                  filter === btn.id
                    ? 'bg-brand-navy text-white border-brand-navy'
                    : 'bg-surface text-ink-secondary border-border-hairline hover:bg-surface-subtle'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm giảng viên..."
                className="w-full h-8 pl-8 pr-3 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
              />
            </div>

            {dirtyRows.length > 0 && (
              <Button
                variant="primary"
                size="sm"
                loading={isSavingAll}
                onClick={handleSaveAll}
                className="whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Lưu tất cả ({dirtyRows.length})</span>
              </Button>
            )}
          </div>
        </div>

        {/* Editable Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-subtle border-b border-border-hairline text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
                <th className="py-2.5 px-4 whitespace-nowrap">Giảng viên</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Chức vụ</th>
                <th className="py-2.5 px-3 whitespace-nowrap text-center">Ràng giờ báo cáo</th>
                <th className="py-2.5 px-3 whitespace-nowrap text-center">Tối thiểu (h)</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Tiến độ chu kỳ</th>
                <th className="py-2.5 px-3 whitespace-nowrap min-w-[200px]">Ghi chú / Lý do</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Lưu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline text-xs">
              {filteredRows.map((row) => {
                const cur = getCurrentRole(row);
                const dirty = isDirty(row);
                const minHours = cur.require_cod_tutor_hours
                  ? Math.max(0, Number(cur.min_required_hours) || 0)
                  : 0;
                const unlocked = !cur.require_cod_tutor_hours || row.cycleCombinedHours >= minHours;

                return (
                  <tr
                    key={row.profile.localUser}
                    className={`transition-colors ${dirty ? 'bg-amber-50/40' : 'hover:bg-surface-subtle/50'}`}
                  >
                    <td className="py-2.5 px-4 align-middle">
                      <div className="font-semibold text-ink-primary">
                        {row.profile.fullName}
                        {row.profile.isFallback && (
                          <span
                            className="ml-0.5 text-amber-600 font-bold"
                            title="Tên fallback (không lấy từ core_people)"
                          >
                            (*)
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-ink-muted font-mono">
                        {row.profile.displayHandle}
                        {row.profile.major ? ` · ${row.profile.major}` : ''}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 align-middle">
                      <select
                        value={cur.position}
                        onChange={(e) =>
                          handlePositionChange(row, e.target.value as GcedPositionType)
                        }
                        className={`h-8 px-2.5 rounded-[var(--radius-sm)] border text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-brand-navy/20 cursor-pointer ${
                          cur.position === 'unit_chair'
                            ? 'bg-brand-navy text-white border-brand-navy'
                            : cur.position === 'programme_head'
                            ? 'bg-[#eef4ff] text-[#002D72] border-[#c8dafc]'
                            : 'bg-surface text-ink-primary border-border-hairline'
                        }`}
                      >
                        {GCED_POSITION_OPTIONS.map((opt) => (
                          <option
                            key={opt.id}
                            value={opt.id}
                            className="bg-surface text-ink-primary"
                          >
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="py-2.5 px-3 align-middle text-center">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={cur.require_cod_tutor_hours}
                          onChange={(e) =>
                            updateDraft(row, {
                              require_cod_tutor_hours: e.target.checked,
                              min_required_hours:
                                e.target.checked && Number(cur.min_required_hours) <= 0
                                  ? 8
                                  : cur.min_required_hours,
                            })
                          }
                          className="rounded border-slate-300 cursor-pointer accent-brand-navy"
                        />
                        <span className="text-[11px] font-medium text-ink-secondary">
                          {cur.require_cod_tutor_hours ? 'Bắt buộc' : 'Miễn'}
                        </span>
                      </label>
                    </td>

                    <td className="py-2.5 px-3 align-middle text-center">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.5}
                        disabled={!cur.require_cod_tutor_hours}
                        value={cur.require_cod_tutor_hours ? cur.min_required_hours : 0}
                        onChange={(e) =>
                          updateDraft(row, {
                            min_required_hours: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-16 h-8 px-2 text-center font-mono tabular-nums rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary disabled:bg-surface-subtle disabled:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
                      />
                    </td>

                    <td className="py-2.5 px-3 align-middle whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono tabular-nums font-bold text-ink-primary">
                          {formatHours(row.cycleCombinedHours)}h
                        </span>
                        {cur.require_cod_tutor_hours ? (
                          unlocked ? (
                            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-semibold">
                              <Unlock className="w-3 h-3" />
                              Mở
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] text-brand-red font-semibold">
                              <Lock className="w-3 h-3" />
                              Thiếu {formatHours(Math.max(0, minHours - row.cycleCombinedHours))}h
                            </span>
                          )
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                            <CheckCircle2 className="w-3 h-3" />
                            Miễn
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 align-middle">
                      <input
                        type="text"
                        value={cur.notes || ''}
                        onChange={(e) => updateDraft(row, { notes: e.target.value })}
                        placeholder="Ghi chú chức vụ / ngoại lệ..."
                        className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
                      />
                    </td>

                    <td className="py-2.5 px-4 align-middle text-right whitespace-nowrap">
                      <Button
                        variant={dirty ? 'navy' : 'outline'}
                        size="sm"
                        disabled={!dirty || isSavingAll}
                        loading={savingUser === row.profile.localUser}
                        onClick={() => handleSaveOne(row)}
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{dirty ? 'Lưu' : 'Đã lưu'}</span>
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
};
