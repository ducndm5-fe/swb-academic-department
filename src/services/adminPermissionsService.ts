import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { ActiveTab } from '../types';

export const SUPER_ADMIN_EMAIL = 'ducndm5@fpt.edu.vn';

export type AccessMode = 'all' | 'custom' | 'none';
export type DefaultAccessMode = 'all' | 'none';

export interface AuthDirectoryUser {
  id: string;
  email: string;
  full_name: string;
  created_at?: string | null;
  last_sign_in_at?: string | null;
  email_confirmed_at?: string | null;
  banned_until?: string | null;
}

export interface UserPermissionRecord {
  user_id: string;
  email: string;
  access_mode: AccessMode;
  allowed_tabs: ActiveTab[];
  is_active: boolean;
  note?: string | null;
  updated_by_email?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface MyAccessPolicy {
  hasTable: boolean;
  isSuperAdmin: boolean;
  defaultAccessMode: DefaultAccessMode;
  record: UserPermissionRecord | null;
}

export const USER_PERMISSIONS_SQL_MIGRATION = `-- Migration: Admin & Per-Account RBAC Permissions
-- Super Admin (highest fixed authority): ducndm5@fpt.edu.vn
-- Lists real Supabase Authentication accounts via a protected SECURITY DEFINER RPC

CREATE OR REPLACE FUNCTION public.is_portal_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT lower(coalesce(auth.jwt() ->> 'email', '')) = 'ducndm5@fpt.edu.vn';
$$;

CREATE TABLE IF NOT EXISTS public.portal_rbac_settings (
  id integer PRIMARY KEY CHECK (id = 1),
  default_access_mode text NOT NULL DEFAULT 'all' CHECK (default_access_mode IN ('all', 'none')),
  updated_by_email text,
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.portal_rbac_settings (id, default_access_mode)
VALUES (1, 'all')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.user_permissions (
  user_id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  access_mode text NOT NULL DEFAULT 'custom' CHECK (access_mode IN ('all', 'custom', 'none')),
  allowed_tabs text[] NOT NULL DEFAULT '{}'::text[],
  is_active boolean NOT NULL DEFAULT true,
  note text,
  updated_by_email text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_user_permissions_email
  ON public.user_permissions (lower(email));

CREATE OR REPLACE FUNCTION public.update_user_permissions_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.email = lower(trim(NEW.email));
  NEW.updated_at = timezone('utc'::text, now());
  IF NEW.email = 'ducndm5@fpt.edu.vn' THEN
    NEW.access_mode = 'all';
    NEW.is_active = true;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_user_permissions_updated_at ON public.user_permissions;
CREATE TRIGGER trg_user_permissions_updated_at
  BEFORE INSERT OR UPDATE ON public.user_permissions
  FOR EACH ROW
  EXECUTE FUNCTION public.update_user_permissions_updated_at();

ALTER TABLE public.portal_rbac_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_permissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read rbac settings" ON public.portal_rbac_settings;
CREATE POLICY "Authenticated can read rbac settings"
  ON public.portal_rbac_settings FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Super admin manages rbac settings" ON public.portal_rbac_settings;
CREATE POLICY "Super admin manages rbac settings"
  ON public.portal_rbac_settings FOR ALL TO authenticated
  USING (public.is_portal_super_admin())
  WITH CHECK (public.is_portal_super_admin());

DROP POLICY IF EXISTS "Read own permission or super admin reads all" ON public.user_permissions;
CREATE POLICY "Read own permission or super admin reads all"
  ON public.user_permissions FOR SELECT TO authenticated
  USING (
    public.is_portal_super_admin()
    OR lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

DROP POLICY IF EXISTS "Super admin inserts permissions" ON public.user_permissions;
CREATE POLICY "Super admin inserts permissions"
  ON public.user_permissions FOR INSERT TO authenticated
  WITH CHECK (public.is_portal_super_admin());

DROP POLICY IF EXISTS "Super admin updates permissions" ON public.user_permissions;
CREATE POLICY "Super admin updates permissions"
  ON public.user_permissions FOR UPDATE TO authenticated
  USING (public.is_portal_super_admin())
  WITH CHECK (public.is_portal_super_admin());

DROP POLICY IF EXISTS "Super admin deletes non-super-admin permissions" ON public.user_permissions;
CREATE POLICY "Super admin deletes non-super-admin permissions"
  ON public.user_permissions FOR DELETE TO authenticated
  USING (
    public.is_portal_super_admin()
    AND lower(email) <> 'ducndm5@fpt.edu.vn'
  );

CREATE OR REPLACE FUNCTION public.admin_list_auth_users()
RETURNS TABLE (
  id uuid,
  email text,
  full_name text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  email_confirmed_at timestamptz,
  banned_until timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  IF NOT public.is_portal_super_admin() THEN
    RAISE EXCEPTION 'Chỉ tài khoản Super Admin (ducndm5@fpt.edu.vn) mới có quyền xem danh sách tài khoản.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    u.id,
    lower(coalesce(u.email, ''))::text AS email,
    coalesce(
      u.raw_user_meta_data ->> 'full_name',
      u.raw_user_meta_data ->> 'name',
      ''
    )::text AS full_name,
    u.created_at,
    u.last_sign_in_at,
    u.email_confirmed_at,
    u.banned_until
  FROM auth.users u
  WHERE u.email IS NOT NULL
  ORDER BY
    CASE WHEN lower(u.email) = 'ducndm5@fpt.edu.vn' THEN 0 ELSE 1 END,
    lower(u.email) ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_auth_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_auth_users() TO authenticated;

NOTIFY pgrst, 'reload schema';`;

export function normalizeEmail(email?: string | null): string {
  return String(email || '').trim().toLowerCase();
}

export function isSuperAdminEmail(email?: string | null): boolean {
  return normalizeEmail(email) === SUPER_ADMIN_EMAIL;
}

function isMissingRbacObjectError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || err?.details || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42883' ||
    code === 'PGRST202' ||
    ((msg.includes('user_permissions') ||
      msg.includes('portal_rbac_settings') ||
      msg.includes('admin_list_auth_users')) &&
      (msg.includes('does not exist') || msg.includes('could not find')))
  );
}

function mapPermissionRow(r: any): UserPermissionRecord {
  const tabs = Array.isArray(r.allowed_tabs)
    ? Array.from(new Set(r.allowed_tabs.map((t: unknown) => String(t || '').trim()).filter(Boolean)))
    : [];
  const rawMode = String(r.access_mode || 'custom');
  const accessMode: AccessMode =
    rawMode === 'all' || rawMode === 'none' || rawMode === 'custom' ? rawMode : 'custom';

  return {
    user_id: String(r.user_id),
    email: normalizeEmail(r.email),
    access_mode: accessMode,
    allowed_tabs: tabs as ActiveTab[],
    is_active: r.is_active !== false,
    note: r.note ? String(r.note).trim() : null,
    updated_by_email: r.updated_by_email ? normalizeEmail(r.updated_by_email) : null,
    created_at: r.created_at ? String(r.created_at) : null,
    updated_at: r.updated_at ? String(r.updated_at) : null,
  };
}

export async function loadMyAccessPolicy(email?: string | null): Promise<MyAccessPolicy> {
  const cleanEmail = normalizeEmail(email);
  const isSuperAdmin = isSuperAdminEmail(cleanEmail);

  if (isSuperAdmin) {
    return {
      hasTable: true,
      isSuperAdmin: true,
      defaultAccessMode: 'all',
      record: null,
    };
  }

  if (!isSupabaseConfigured() || !cleanEmail) {
    return {
      hasTable: false,
      isSuperAdmin: false,
      defaultAccessMode: 'all',
      record: null,
    };
  }

  const [settingsRes, permRes] = await Promise.all([
    supabase
      .from('portal_rbac_settings')
      .select('default_access_mode')
      .eq('id', 1)
      .maybeSingle(),
    supabase
      .from('user_permissions')
      .select(
        'user_id, email, access_mode, allowed_tabs, is_active, note, updated_by_email, created_at, updated_at'
      )
      .eq('email', cleanEmail)
      .maybeSingle(),
  ]);

  if (settingsRes.error && isMissingRbacObjectError(settingsRes.error)) {
    return { hasTable: false, isSuperAdmin: false, defaultAccessMode: 'all', record: null };
  }
  if (permRes.error && isMissingRbacObjectError(permRes.error)) {
    return { hasTable: false, isSuperAdmin: false, defaultAccessMode: 'all', record: null };
  }

  const defaultAccessMode: DefaultAccessMode =
    settingsRes.data?.default_access_mode === 'none' ? 'none' : 'all';

  return {
    hasTable: true,
    isSuperAdmin: false,
    defaultAccessMode,
    record: permRes.data ? mapPermissionRow(permRes.data) : null,
  };
}

export async function loadAdminDirectory(): Promise<{
  hasTable: boolean;
  hasRpc: boolean;
  users: AuthDirectoryUser[];
  permissions: UserPermissionRecord[];
  defaultAccessMode: DefaultAccessMode;
  rpcError?: string | null;
}> {
  if (!isSupabaseConfigured()) {
    return {
      hasTable: false,
      hasRpc: false,
      users: [],
      permissions: [],
      defaultAccessMode: 'all',
    };
  }

  const [rpcRes, permRes, settingsRes] = await Promise.all([
    supabase.rpc('admin_list_auth_users'),
    supabase
      .from('user_permissions')
      .select(
        'user_id, email, access_mode, allowed_tabs, is_active, note, updated_by_email, created_at, updated_at'
      )
      .order('email', { ascending: true }),
    supabase
      .from('portal_rbac_settings')
      .select('default_access_mode')
      .eq('id', 1)
      .maybeSingle(),
  ]);

  const tableMissing =
    (permRes.error && isMissingRbacObjectError(permRes.error)) ||
    (settingsRes.error && isMissingRbacObjectError(settingsRes.error));

  const rpcMissing = Boolean(rpcRes.error && isMissingRbacObjectError(rpcRes.error));

  if (tableMissing) {
    return {
      hasTable: false,
      hasRpc: !rpcMissing && !rpcRes.error,
      users: [],
      permissions: [],
      defaultAccessMode: 'all',
      rpcError: rpcRes.error ? rpcRes.error.message : null,
    };
  }

  if (permRes.error) {
    throw new Error(`Không thể tải bảng phân quyền: ${permRes.error.message}`);
  }

  const permissions = (permRes.data || []).map(mapPermissionRow);
  const users: AuthDirectoryUser[] = Array.isArray(rpcRes.data)
    ? rpcRes.data.map((u: any) => ({
        id: String(u.id),
        email: normalizeEmail(u.email),
        full_name: String(u.full_name || '').trim(),
        created_at: u.created_at ? String(u.created_at) : null,
        last_sign_in_at: u.last_sign_in_at ? String(u.last_sign_in_at) : null,
        email_confirmed_at: u.email_confirmed_at ? String(u.email_confirmed_at) : null,
        banned_until: u.banned_until ? String(u.banned_until) : null,
      }))
    : [];

  const defaultAccessMode: DefaultAccessMode =
    settingsRes.data?.default_access_mode === 'none' ? 'none' : 'all';

  return {
    hasTable: true,
    hasRpc: !rpcMissing && !rpcRes.error,
    users,
    permissions,
    defaultAccessMode,
    rpcError: rpcRes.error && !rpcMissing ? rpcRes.error.message : null,
  };
}

export async function upsertUserPermission(
  entry: {
    user_id: string;
    email: string;
    access_mode: AccessMode;
    allowed_tabs: ActiveTab[];
    is_active: boolean;
    note?: string | null;
  },
  actorEmail?: string | null
): Promise<UserPermissionRecord> {
  const email = normalizeEmail(entry.email);
  const safeMode: AccessMode = isSuperAdminEmail(email) ? 'all' : entry.access_mode;
  const safeActive = isSuperAdminEmail(email) ? true : entry.is_active;
  const safeTabs = Array.from(
    new Set(entry.allowed_tabs.filter((t) => t !== 'admin'))
  );

  const payload = {
    user_id: entry.user_id,
    email,
    access_mode: safeMode,
    allowed_tabs: safeTabs,
    is_active: safeActive,
    note: entry.note?.trim() || null,
    updated_by_email: normalizeEmail(actorEmail) || null,
  };

  const { data, error } = await supabase
    .from('user_permissions')
    .upsert(payload, { onConflict: 'user_id' })
    .select(
      'user_id, email, access_mode, allowed_tabs, is_active, note, updated_by_email, created_at, updated_at'
    )
    .single();

  if (error) {
    if (isMissingRbacObjectError(error)) {
      throw new Error('Chưa tạo bảng user_permissions trên Supabase. Vui lòng chạy SQL migration trước.');
    }
    throw new Error(`Không thể lưu phân quyền: ${error.message}`);
  }

  return mapPermissionRow(data);
}

export async function deleteUserPermission(userId: string): Promise<void> {
  const { error } = await supabase
    .from('user_permissions')
    .delete()
    .eq('user_id', userId);

  if (error) {
    throw new Error(`Không thể đặt lại phân quyền: ${error.message}`);
  }
}

export async function updateDefaultAccessMode(
  mode: DefaultAccessMode,
  actorEmail?: string | null
): Promise<DefaultAccessMode> {
  const { data, error } = await supabase
    .from('portal_rbac_settings')
    .upsert(
      {
        id: 1,
        default_access_mode: mode,
        updated_by_email: normalizeEmail(actorEmail) || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    )
    .select('default_access_mode')
    .single();

  if (error) {
    if (isMissingRbacObjectError(error)) {
      throw new Error('Chưa tạo bảng portal_rbac_settings trên Supabase. Vui lòng chạy SQL migration trước.');
    }
    throw new Error(`Không thể cập nhật quyền mặc định: ${error.message}`);
  }

  return data?.default_access_mode === 'none' ? 'none' : 'all';
}
