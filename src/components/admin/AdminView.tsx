import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Database,
  Lock,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { ActiveTab } from '../../types';
import { NAV_ROUTE_ITEMS, NAV_SECTIONS } from '../../navigation/routes';
import { useAuth } from '../AuthGate';
import {
  AccessMode,
  AuthDirectoryUser,
  DefaultAccessMode,
  SUPER_ADMIN_EMAIL,
  USER_PERMISSIONS_SQL_MIGRATION,
  UserPermissionRecord,
  deleteUserPermission,
  isSuperAdminEmail,
  loadAdminDirectory,
  updateDefaultAccessMode,
  upsertUserPermission,
} from '../../services/adminPermissionsService';
import { usePermissions } from '../../context/PermissionsContext';

interface PermissionGroup {
  id: string;
  label: string;
  items: Array<{ id: ActiveTab; label: string; path: string }>;
}

const ROUTE_META_MAP = new Map(NAV_ROUTE_ITEMS.map((item) => [item.id, item]));

const PERMISSION_GROUPS: PermissionGroup[] = [
  ...NAV_SECTIONS.map((sec) => ({
    id: sec.id,
    label: sec.label,
    items: sec.itemIds
      .map((id) => ROUTE_META_MAP.get(id))
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .map((x) => ({ id: x.id, label: x.label, path: x.path })),
  })),
  {
    id: 'tools_data',
    label: 'Tools & Data',
    items: [
      {
        id: 'data_sync',
        label: ROUTE_META_MAP.get('data_sync')?.label || 'Data sync & schema',
        path: ROUTE_META_MAP.get('data_sync')?.path || '/data-sync',
      },
    ],
  },
];

const ALL_CONTROLLABLE_TABS: ActiveTab[] = PERMISSION_GROUPS.flatMap((g) =>
  g.items.map((i) => i.id)
);

const QUICK_PRESETS: Array<{ id: string; label: string; sectionIds: string[] }> = [
  { id: 'overall', label: 'Chỉ Tổng quan', sectionIds: ['all_of_overall'] },
  {
    id: 'academic',
    label: 'Học vụ & SV',
    sectionIds: ['all_of_overall', 'portal', 'planning'],
  },
  { id: 'exam_qa', label: 'Khảo thí & QA', sectionIds: ['operations', 'lecturer_qa'] },
  { id: 'gced', label: 'GCED & VOV', sectionIds: ['gced_vov'] },
  { id: 'material', label: 'Material support', sectionIds: ['material_support'] },
];

function formatDateTimeVn(iso?: string | null): string {
  if (!iso) return 'Chưa từng đăng nhập';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

const IndeterminateCheckbox: React.FC<{
  checked: boolean;
  indeterminate: boolean;
  disabled?: boolean;
  onChange: () => void;
}> = ({ checked, indeterminate, disabled, onChange }) => {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      disabled={disabled}
      onChange={onChange}
      className="w-4 h-4 rounded accent-blue-700 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
    />
  );
};

export const AdminView: React.FC = () => {
  const auth = useAuth();
  const { refreshPermissions } = usePermissions();
  const actorEmail = auth.user?.email ?? null;
  const isAllowedAdmin = isSuperAdminEmail(actorEmail);

  const [isLoading, setIsLoading] = useState(true);
  const [hasTable, setHasTable] = useState(true);
  const [hasRpc, setHasRpc] = useState(true);
  const [rpcError, setRpcError] = useState<string | null>(null);
  const [users, setUsers] = useState<AuthDirectoryUser[]>([]);
  const [permissions, setPermissions] = useState<UserPermissionRecord[]>([]);
  const [defaultAccessMode, setDefaultAccessMode] = useState<DefaultAccessMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  // Draft state for currently selected user
  const [draftMode, setDraftMode] = useState<AccessMode>('all');
  const [draftTabs, setDraftTabs] = useState<Set<ActiveTab>>(new Set());
  const [draftActive, setDraftActive] = useState<boolean>(true);
  const [draftNote, setDraftNote] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isUpdatingDefault, setIsUpdatingDefault] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [sqlModalOpen, setSqlModalOpen] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 2800);
  }, []);

  const fetchDirectory = useCallback(async () => {
    if (!isAllowedAdmin) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await loadAdminDirectory();
      setHasTable(res.hasTable);
      setHasRpc(res.hasRpc);
      setRpcError(res.rpcError ?? null);
      setUsers(res.users);
      setPermissions(res.permissions);
      setDefaultAccessMode(res.defaultAccessMode);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể tải danh sách tài khoản.');
    } finally {
      setIsLoading(false);
    }
  }, [isAllowedAdmin]);

  useEffect(() => {
    void fetchDirectory();
  }, [fetchDirectory]);

  const permissionMap = useMemo(
    () => new Map<string, UserPermissionRecord>(permissions.map((p) => [p.user_id, p])),
    [permissions]
  );

  // Merge Auth users + any orphan permission rows
  const mergedUsers = useMemo<AuthDirectoryUser[]>(() => {
    const byId = new Map<string, AuthDirectoryUser>();
    for (const u of users) {
      byId.set(u.id, u);
    }
    for (const p of permissions) {
      if (!byId.has(p.user_id)) {
        byId.set(p.user_id, {
          id: p.user_id,
          email: p.email,
          full_name: '',
          created_at: p.created_at,
        });
      }
    }
    return Array.from(byId.values()).sort((a, b) => {
      const aSuper = isSuperAdminEmail(a.email) ? 0 : 1;
      const bSuper = isSuperAdminEmail(b.email) ? 0 : 1;
      if (aSuper !== bSuper) return aSuper - bSuper;
      return a.email.localeCompare(b.email);
    });
  }, [users, permissions]);

  // Auto-select first user when loaded
  useEffect(() => {
    if (mergedUsers.length === 0) {
      setSelectedUserId(null);
      return;
    }
    if (!selectedUserId || !mergedUsers.some((u) => u.id === selectedUserId)) {
      setSelectedUserId(mergedUsers[0].id);
    }
  }, [mergedUsers, selectedUserId]);

  const selectedUser = useMemo(
    () => mergedUsers.find((u) => u.id === selectedUserId) ?? null,
    [mergedUsers, selectedUserId]
  );

  const selectedRecord = selectedUser ? permissionMap.get(selectedUser.id) ?? null : null;
  const isSelectedSuperAdmin = Boolean(selectedUser && isSuperAdminEmail(selectedUser.email));

  // Sync draft state when selected user or saved record changes
  useEffect(() => {
    if (!selectedUser) return;
    if (isSuperAdminEmail(selectedUser.email)) {
      setDraftMode('all');
      setDraftTabs(new Set(ALL_CONTROLLABLE_TABS));
      setDraftActive(true);
      setDraftNote('Super Admin — Toàn quyền hệ thống (cố định)');
      return;
    }
    if (selectedRecord) {
      setDraftMode(selectedRecord.access_mode);
      setDraftTabs(new Set(selectedRecord.allowed_tabs));
      setDraftActive(selectedRecord.is_active);
      setDraftNote(selectedRecord.note || '');
    } else {
      setDraftMode(defaultAccessMode);
      setDraftTabs(defaultAccessMode === 'all' ? new Set(ALL_CONTROLLABLE_TABS) : new Set());
      setDraftActive(true);
      setDraftNote('');
    }
  }, [selectedUser, selectedRecord, defaultAccessMode]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return mergedUsers;
    return mergedUsers.filter((u) => {
      const rec = permissionMap.get(u.id);
      const hay = [u.email, u.full_name, rec?.note || ''].join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [mergedUsers, searchQuery, permissionMap]);

  const stats = useMemo(() => {
    let fullCount = 0;
    let customCount = 0;
    let blockedCount = 0;
    for (const u of mergedUsers) {
      if (isSuperAdminEmail(u.email)) {
        fullCount += 1;
        continue;
      }
      const rec = permissionMap.get(u.id);
      if (!rec) {
        if (defaultAccessMode === 'all') fullCount += 1;
        else blockedCount += 1;
      } else if (!rec.is_active || rec.access_mode === 'none') {
        blockedCount += 1;
      } else if (rec.access_mode === 'all') {
        fullCount += 1;
      } else {
        customCount += 1;
      }
    }
    return {
      total: mergedUsers.length,
      fullCount,
      customCount,
      blockedCount,
    };
  }, [mergedUsers, permissionMap, defaultAccessMode]);

  const isDirty = useMemo(() => {
    if (!selectedUser || isSelectedSuperAdmin) return false;
    const origMode: AccessMode = selectedRecord ? selectedRecord.access_mode : defaultAccessMode;
    const origActive = selectedRecord ? selectedRecord.is_active : true;
    const origNote = selectedRecord?.note || '';
    const origTabs = new Set<ActiveTab>(
      selectedRecord
        ? selectedRecord.allowed_tabs
        : defaultAccessMode === 'all'
          ? ALL_CONTROLLABLE_TABS
          : []
    );

    if (draftMode !== origMode) return true;
    if (draftActive !== origActive) return true;
    if (draftNote.trim() !== origNote.trim()) return true;
    if (draftMode === 'custom') {
      if (draftTabs.size !== origTabs.size) return true;
      for (const t of draftTabs) {
        if (!origTabs.has(t)) return true;
      }
    }
    return false;
  }, [
    selectedUser,
    isSelectedSuperAdmin,
    selectedRecord,
    defaultAccessMode,
    draftMode,
    draftActive,
    draftNote,
    draftTabs,
  ]);

  const handleToggleTab = (tabId: ActiveTab) => {
    if (isSelectedSuperAdmin) return;
    setDraftMode('custom');
    setDraftTabs((prev) => {
      const next = new Set(prev);
      if (next.has(tabId)) next.delete(tabId);
      else next.add(tabId);
      return next;
    });
  };

  const handleToggleSection = (group: PermissionGroup) => {
    if (isSelectedSuperAdmin) return;
    setDraftMode('custom');
    const ids = group.items.map((i) => i.id);
    setDraftTabs((prev) => {
      const next = new Set(prev);
      const allSelected = ids.every((id) => next.has(id));
      if (allSelected) {
        ids.forEach((id) => next.delete(id));
      } else {
        ids.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const applyPreset = (sectionIds: string[]) => {
    if (isSelectedSuperAdmin) return;
    const next = new Set<ActiveTab>();
    for (const g of PERMISSION_GROUPS) {
      if (sectionIds.includes(g.id)) {
        g.items.forEach((i) => next.add(i.id));
      }
    }
    setDraftMode('custom');
    setDraftTabs(next);
  };

  const handleSave = async () => {
    if (!selectedUser || isSelectedSuperAdmin || !hasTable) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const saved = await upsertUserPermission(
        {
          user_id: selectedUser.id,
          email: selectedUser.email,
          access_mode: draftMode,
          allowed_tabs:
            draftMode === 'all'
              ? ALL_CONTROLLABLE_TABS
              : draftMode === 'none'
                ? []
                : Array.from(draftTabs),
          is_active: draftActive,
          note: draftNote.trim() || null,
        },
        actorEmail
      );
      setPermissions((prev) => {
        const rest = prev.filter((p) => p.user_id !== saved.user_id);
        return [...rest, saved].sort((a, b) => a.email.localeCompare(b.email));
      });
      await refreshPermissions();
      showToast(`Đã lưu phân quyền cho ${saved.email}`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể lưu phân quyền.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetToDefault = async () => {
    if (!selectedUser || !selectedRecord || isSelectedSuperAdmin || !hasTable) return;
    setIsResetting(true);
    setErrorMsg(null);
    try {
      await deleteUserPermission(selectedUser.id);
      setPermissions((prev) => prev.filter((p) => p.user_id !== selectedUser.id));
      showToast(`Đã đặt lại quyền mặc định cho ${selectedUser.email}`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể đặt lại phân quyền.');
    } finally {
      setIsResetting(false);
    }
  };

  const handleDefaultModeChange = async (mode: DefaultAccessMode) => {
    if (!hasTable || mode === defaultAccessMode) return;
    setIsUpdatingDefault(true);
    setErrorMsg(null);
    try {
      const updated = await updateDefaultAccessMode(mode, actorEmail);
      setDefaultAccessMode(updated);
      showToast(
        updated === 'all'
          ? 'Tài khoản chưa cấu hình: Cho phép tất cả tab'
          : 'Tài khoản chưa cấu hình: Chặn cho đến khi được cấp quyền'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể cập nhật quyền mặc định.');
    } finally {
      setIsUpdatingDefault(false);
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(USER_PERMISSIONS_SQL_MIGRATION);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      // Ignore
    }
  };

  // Strict UI guard
  if (!isAllowedAdmin) {
    return (
      <div className="max-w-lg mx-auto my-12 bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-8 text-center space-y-3">
        <div className="w-11 h-11 rounded-[var(--radius-md)] bg-rose-50 text-rose-700 flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5" />
        </div>
        <h2 className="text-lg font-bold text-ink-primary">Chỉ dành cho Super Admin</h2>
        <p className="text-xs text-ink-secondary leading-relaxed">
          Khu vực phân quyền tài khoản chỉ mở cho <span className="font-semibold text-ink-primary">{SUPER_ADMIN_EMAIL}</span>.
          {actorEmail && (
            <>
              {' '}
              Bạn đang đăng nhập bằng <span className="font-mono">{actorEmail}</span>.
            </>
          )}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="text-xs font-medium text-ink-muted flex items-center gap-1.5">
            <span>Tools &amp; Data</span>
            <span aria-hidden="true">/</span>
            <span className="text-ink-primary">Admin</span>
          </div>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-ink-primary leading-tight">
            Quản lý tài khoản &amp; phân quyền truy cập
          </h1>
          <p className="text-xs sm:text-[13px] text-ink-secondary">
            Đồng bộ danh sách từ Supabase Authentication — kiểm soát chi tiết từng danh mục và tab con cho mỗi tài khoản. Super Admin cố định: <span className="font-semibold text-ink-primary">{SUPER_ADMIN_EMAIL}</span>.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {(!hasTable || !hasRpc) && (
            <button
              type="button"
              onClick={() => setSqlModalOpen(true)}
              className="h-9 px-3 rounded-[var(--radius-md)] border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              <span>SQL migration</span>
            </button>
          )}
          {hasTable && (
            <label className="h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs text-ink-secondary inline-flex items-center gap-2 whitespace-nowrap">
              <span>Tài khoản mới:</span>
              <select
                value={defaultAccessMode}
                disabled={isUpdatingDefault}
                onChange={(e) => void handleDefaultModeChange(e.target.value as DefaultAccessMode)}
                className="font-semibold text-ink-primary bg-transparent focus:outline-none cursor-pointer"
              >
                <option value="all">Cho phép tất cả</option>
                <option value="none">Chặn mặc định</option>
              </select>
            </label>
          )}
          <button
            type="button"
            onClick={() => void fetchDirectory()}
            disabled={isLoading}
            className="h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-white hover:bg-slate-50 text-xs font-medium text-ink-secondary hover:text-ink-primary inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* Missing SQL / RPC notice */}
      {(!hasTable || !hasRpc) && !isLoading && (
        <div className="p-4 rounded-[var(--radius-lg)] border border-amber-300 bg-amber-50/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Database className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 space-y-0.5">
              <p className="font-bold">
                Chưa hoàn tất SQL phân quyền trên Supabase
              </p>
              <p className="text-amber-800">
                Bấm nút bên cạnh để copy câu lệnh SQL và chạy 1 lần trong Supabase SQL Editor. Lệnh sẽ tạo bảng <span className="font-mono">user_permissions</span>, <span className="font-mono">portal_rbac_settings</span> và hàm đọc danh sách Supabase Authentication chỉ mở riêng cho <span className="font-mono">{SUPER_ADMIN_EMAIL}</span>.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSqlModalOpen(true)}
            className="h-8 px-3.5 rounded-[var(--radius-md)] bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold shrink-0 whitespace-nowrap"
          >
            Xem &amp; copy SQL
          </button>
        </div>
      )}

      {(errorMsg || rpcError) && (
        <div className="p-3 rounded-[var(--radius-md)] border border-rose-200 bg-rose-50 text-xs text-rose-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg || rpcError}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-rose-700">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-40 px-4 py-2.5 rounded-[var(--radius-md)] bg-slate-900 text-white text-xs font-medium shadow-lg flex items-center gap-2">
          <Check className="w-3.5 h-3.5 text-emerald-400" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* 4-Column Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] px-4 py-3">
          <div className="text-xs text-ink-muted">Tài khoản Supabase Auth</div>
          <div className="mt-1 text-2xl font-bold text-ink-primary tabular-nums">{stats.total}</div>
        </div>
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] px-4 py-3">
          <div className="text-xs text-ink-muted">Toàn quyền / Theo mặc định</div>
          <div className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">{stats.fullCount}</div>
        </div>
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] px-4 py-3">
          <div className="text-xs text-ink-muted">Phân quyền tùy chỉnh</div>
          <div className="mt-1 text-2xl font-bold text-blue-700 tabular-nums">{stats.customCount}</div>
        </div>
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] px-4 py-3">
          <div className="text-xs text-ink-muted">Tạm khóa / Chặn mặc định</div>
          <div className="mt-1 text-2xl font-bold text-rose-700 tabular-nums">{stats.blockedCount}</div>
        </div>
      </section>

      {/* Main 2-Pane Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Pane: Auth Users Directory */}
        <aside className="lg:col-span-4 bg-surface border border-border-hairline rounded-[var(--radius-lg)] overflow-hidden">
          <div className="p-3 border-b border-border-hairline space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink-primary">
                Danh sách tài khoản ({filteredUsers.length})
              </span>
              <span className="text-[11px] text-ink-muted">Supabase Auth</span>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm theo email, tên, ghi chú..."
                className="w-full h-8 pl-8 pr-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>

          <div className="divide-y divide-border-hairline max-h-[640px] overflow-y-auto">
            {isLoading ? (
              <div className="p-4 space-y-2.5">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-12 bg-slate-100 rounded-[var(--radius-md)] animate-pulse" />
                ))}
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="p-6 text-center text-xs text-ink-muted">
                {mergedUsers.length === 0
                  ? 'Chưa có danh sách tài khoản. Hãy chạy SQL migration để đồng bộ từ Supabase Authentication.'
                  : 'Không tìm thấy tài khoản khớp từ khóa.'}
              </div>
            ) : (
              filteredUsers.map((u) => {
                const isSuper = isSuperAdminEmail(u.email);
                const rec = permissionMap.get(u.id);
                const isSelected = selectedUserId === u.id;

                let accessText = 'Theo mặc định';
                let accessClass = 'text-ink-muted';
                if (isSuper) {
                  accessText = 'Super Admin · Toàn quyền';
                  accessClass = 'text-blue-700 font-semibold';
                } else if (rec && !rec.is_active) {
                  accessText = 'Đã tạm khóa';
                  accessClass = 'text-rose-700 font-semibold';
                } else if (rec?.access_mode === 'none') {
                  accessText = 'Chặn toàn bộ';
                  accessClass = 'text-rose-700 font-semibold';
                } else if (rec?.access_mode === 'all') {
                  accessText = 'Toàn quyền tab';
                  accessClass = 'text-emerald-700 font-medium';
                } else if (rec?.access_mode === 'custom') {
                  accessText = `${rec.allowed_tabs.length}/${ALL_CONTROLLABLE_TABS.length} tab`;
                  accessClass = 'text-blue-700 font-medium';
                } else {
                  accessText =
                    defaultAccessMode === 'all' ? 'Mặc định: Toàn quyền' : 'Mặc định: Chờ duyệt';
                  accessClass = defaultAccessMode === 'all' ? 'text-emerald-700' : 'text-amber-700';
                }

                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setSelectedUserId(u.id)}
                    className={`w-full text-left px-3.5 py-3 transition-colors space-y-1 ${
                      isSelected ? 'bg-blue-50/75' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <span
                        className={`text-xs font-semibold truncate ${
                          isSelected ? 'text-blue-900' : 'text-ink-primary'
                        }`}
                      >
                        {u.email}
                      </span>
                      {isSuper && <ShieldCheck className="w-3.5 h-3.5 text-blue-700 shrink-0" />}
                    </div>
                    <div className="text-[11px] flex flex-wrap items-center gap-x-1.5 text-ink-muted">
                      <span className={`${accessClass} tabular-nums`}>{accessText}</span>
                      {u.full_name && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{u.full_name}</span>
                        </>
                      )}
                      {rec?.note && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{rec.note}</span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Pane: Granular Permission Matrix */}
        <section className="lg:col-span-8 bg-surface border border-border-hairline rounded-[var(--radius-lg)] overflow-hidden">
          {!selectedUser ? (
            <div className="p-12 text-center text-xs text-ink-muted">
              Chọn một tài khoản ở danh sách bên trái để xem và điều chỉnh quyền truy cập.
            </div>
          ) : (
            <div className="divide-y divide-border-hairline">
              {/* Selected user header */}
              <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-bold text-ink-primary break-all">
                      {selectedUser.email}
                    </h2>
                    {isSelectedSuperAdmin && (
                      <span className="text-xs font-semibold text-blue-700">
                        · Super Admin cố định
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-ink-muted flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                    {selectedUser.full_name && <span>{selectedUser.full_name}</span>}
                    {selectedUser.full_name && <span aria-hidden="true">·</span>}
                    <span>Đăng nhập gần nhất: {formatDateTimeVn(selectedUser.last_sign_in_at)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {selectedUser.email_confirmed_at ? 'Đã xác thực email' : 'Chưa xác thực email'}
                    </span>
                  </div>
                </div>

                {!isSelectedSuperAdmin && hasTable && (
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setDraftActive((v) => !v)}
                      className={`h-8 px-3 rounded-[var(--radius-md)] border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        draftActive
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                          : 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100'
                      }`}
                    >
                      {draftActive ? (
                        <>
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Đang hoạt động</span>
                        </>
                      ) : (
                        <>
                          <UserX className="w-3.5 h-3.5" />
                          <span>Đang tạm khóa</span>
                        </>
                      )}
                    </button>

                    {selectedRecord && (
                      <button
                        type="button"
                        disabled={isResetting}
                        onClick={() => void handleResetToDefault()}
                        className="h-8 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white hover:bg-slate-50 text-xs font-medium text-ink-secondary inline-flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
                        title="Xóa cấu hình riêng và quay về chính sách mặc định"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Đặt lại</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Access mode & quick presets */}
              <div className="px-5 py-3.5 space-y-3 bg-slate-50/50">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="inline-flex items-center p-0.5 rounded-[var(--radius-md)] bg-slate-200/70 self-start">
                    {[
                      { id: 'all' as AccessMode, label: 'Toàn quyền tab' },
                      { id: 'custom' as AccessMode, label: 'Tùy chỉnh từng tab' },
                      { id: 'none' as AccessMode, label: 'Chặn toàn bộ' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isSelectedSuperAdmin}
                        onClick={() => {
                          setDraftMode(opt.id);
                          if (opt.id === 'all') setDraftTabs(new Set(ALL_CONTROLLABLE_TABS));
                          if (opt.id === 'none') setDraftTabs(new Set());
                        }}
                        className={`h-8 px-3 rounded-[var(--radius-sm)] text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-60 ${
                          draftMode === opt.id
                            ? 'bg-white text-ink-primary shadow-2xs font-semibold'
                            : 'text-ink-secondary hover:text-ink-primary'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {!isSelectedSuperAdmin && (
                    <div className="flex items-center gap-1.5 flex-wrap text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setDraftMode('custom');
                          setDraftTabs(new Set(ALL_CONTROLLABLE_TABS));
                        }}
                        className="h-7 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-white hover:bg-slate-50 text-ink-secondary font-medium"
                      >
                        Chọn tất cả
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDraftMode('custom');
                          setDraftTabs(new Set());
                        }}
                        className="h-7 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-white hover:bg-slate-50 text-ink-secondary font-medium"
                      >
                        Bỏ chọn
                      </button>
                    </div>
                  )}
                </div>

                {!isSelectedSuperAdmin && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] text-ink-muted mr-1">Gợi ý nhanh:</span>
                    {QUICK_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset.sectionIds)}
                        className="h-6 px-2 rounded-[var(--radius-sm)] border border-border-hairline bg-white hover:border-blue-300 hover:text-blue-700 text-[11px] font-medium text-ink-secondary transition-colors whitespace-nowrap"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <label className="text-xs font-medium text-ink-secondary shrink-0">
                    Ghi chú:
                  </label>
                  <input
                    type="text"
                    disabled={isSelectedSuperAdmin}
                    value={draftNote}
                    onChange={(e) => setDraftNote(e.target.value)}
                    placeholder="Ví dụ: Chuyên viên khảo thí, phụ trách FE report..."
                    className="flex-1 h-8 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs disabled:bg-slate-100 disabled:text-ink-muted focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
              </div>

              {/* Section / Child Tab Matrix */}
              <div className="p-5 space-y-4">
                {draftMode === 'none' && !isSelectedSuperAdmin && (
                  <div className="p-3 rounded-[var(--radius-md)] border border-rose-200 bg-rose-50 text-xs text-rose-800">
                    Tài khoản này sẽ không thấy hoặc truy cập được bất kỳ danh mục nào sau khi đăng nhập.
                  </div>
                )}
                {!draftActive && !isSelectedSuperAdmin && (
                  <div className="p-3 rounded-[var(--radius-md)] border border-rose-200 bg-rose-50 text-xs text-rose-800">
                    Tài khoản đang bị tạm khóa khỏi hệ thống — mọi tab đều bị chặn bất kể danh sách bên dưới.
                  </div>
                )}

                <div className="space-y-3">
                  {PERMISSION_GROUPS.map((group) => {
                    const effectiveCheckedCount = isSelectedSuperAdmin || draftMode === 'all'
                      ? group.items.length
                      : draftMode === 'none'
                        ? 0
                        : group.items.filter((i) => draftTabs.has(i.id)).length;
                    const allChecked = effectiveCheckedCount === group.items.length;
                    const someChecked = effectiveCheckedCount > 0 && !allChecked;

                    return (
                      <div
                        key={group.id}
                        className="border border-border-hairline rounded-[var(--radius-md)] overflow-hidden"
                      >
                        <label
                          className={`px-3.5 py-2.5 bg-slate-50/80 border-b border-border-hairline flex items-center justify-between gap-2 ${
                            isSelectedSuperAdmin ? 'cursor-default' : 'cursor-pointer hover:bg-slate-100/70'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <IndeterminateCheckbox
                              checked={allChecked}
                              indeterminate={someChecked}
                              disabled={isSelectedSuperAdmin}
                              onChange={() => handleToggleSection(group)}
                            />
                            <span className="text-xs font-bold text-ink-primary truncate">
                              {group.label}
                            </span>
                          </div>
                          <span className="text-[11px] text-ink-muted tabular-nums shrink-0">
                            {effectiveCheckedCount}/{group.items.length} tab
                          </span>
                        </label>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-3 gap-y-2 p-3 bg-white">
                          {group.items.map((item) => {
                            const checked =
                              isSelectedSuperAdmin || draftMode === 'all'
                                ? true
                                : draftMode === 'none'
                                  ? false
                                  : draftTabs.has(item.id);
                            return (
                              <label
                                key={item.id}
                                className={`flex items-start gap-2 px-2 py-1.5 rounded-[var(--radius-sm)] transition-colors ${
                                  isSelectedSuperAdmin
                                    ? 'cursor-default'
                                    : 'cursor-pointer hover:bg-slate-50'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={isSelectedSuperAdmin}
                                  onChange={() => handleToggleTab(item.id)}
                                  className="mt-0.5 w-3.5 h-3.5 accent-blue-700 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                                />
                                <div className="min-w-0">
                                  <div
                                    className={`text-xs font-medium leading-tight ${
                                      checked ? 'text-ink-primary' : 'text-ink-muted'
                                    }`}
                                  >
                                    {item.label}
                                  </div>
                                  <div className="text-[10px] font-mono text-ink-muted truncate mt-0.5">
                                    {item.path}
                                  </div>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Footer save bar */}
              {!isSelectedSuperAdmin && (
                <div className="px-5 py-3 border-t border-border-hairline bg-slate-50/80 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-ink-muted">
                    {isDirty
                      ? 'Có thay đổi phân quyền chưa được lưu.'
                      : selectedRecord?.updated_at
                        ? `Cập nhật gần nhất: ${formatDateTimeVn(selectedRecord.updated_at)}`
                        : 'Đang dùng chính sách mặc định.'}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isSaving || !isDirty || !hasTable}
                      onClick={() => void handleSave()}
                      className="h-9 px-4 rounded-[var(--radius-md)] bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isSaving ? 'Đang lưu...' : 'Lưu phân quyền'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* SQL Migration Modal */}
      {sqlModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 sm:p-5 backdrop-blur-[1px]"
          onClick={() => setSqlModalOpen(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[88vh] bg-white rounded-[var(--radius-lg)] border border-border-hairline shadow-xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-border-hairline flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Database className="w-4 h-4 text-amber-700" />
                <div>
                  <h3 className="text-base font-bold text-ink-primary">
                    SQL khởi tạo phân quyền Admin (Supabase)
                  </h3>
                  <p className="text-xs text-ink-muted">
                    Chạy 1 lần trong Supabase SQL Editor để tạo bảng <span className="font-mono">user_permissions</span>, <span className="font-mono">portal_rbac_settings</span> và hàm đọc danh sách Supabase Authentication bảo vệ riêng cho <span className="font-mono">{SUPER_ADMIN_EMAIL}</span>.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSqlModalOpen(false)}
                className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-ink-primary hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 flex-1 overflow-y-auto">
              <pre className="p-4 rounded-[var(--radius-md)] bg-slate-900 text-slate-100 text-[11px] font-mono leading-relaxed overflow-x-auto whitespace-pre">
                {USER_PERMISSIONS_SQL_MIGRATION}
              </pre>
            </div>

            <div className="px-5 py-3 border-t border-border-hairline bg-slate-50/70 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSqlModalOpen(false)}
                className="h-9 px-4 rounded-[var(--radius-md)] border border-border-hairline bg-white hover:bg-slate-50 text-xs font-medium text-ink-secondary"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => void handleCopySql()}
                className="h-9 px-4 rounded-[var(--radius-md)] bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSql ? 'Đã copy SQL' : 'Copy SQL migration'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
