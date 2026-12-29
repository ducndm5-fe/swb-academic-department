-- Migration: Admin & Per-Account RBAC Permissions
-- Super Admin (highest fixed authority): ducndm5@fpt.edu.vn
-- Lists real Supabase Authentication accounts via a protected SECURITY DEFINER RPC
-- (only callable by ducndm5@fpt.edu.vn, returning only non-secret display fields).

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
  -- Always preserve full active access for Super Admin account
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

-- portal_rbac_settings policies
DROP POLICY IF EXISTS "Authenticated can read rbac settings" ON public.portal_rbac_settings;
CREATE POLICY "Authenticated can read rbac settings"
  ON public.portal_rbac_settings
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Super admin manages rbac settings" ON public.portal_rbac_settings;
CREATE POLICY "Super admin manages rbac settings"
  ON public.portal_rbac_settings
  FOR ALL
  TO authenticated
  USING (public.is_portal_super_admin())
  WITH CHECK (public.is_portal_super_admin());

-- user_permissions policies
DROP POLICY IF EXISTS "Read own permission or super admin reads all" ON public.user_permissions;
CREATE POLICY "Read own permission or super admin reads all"
  ON public.user_permissions
  FOR SELECT
  TO authenticated
  USING (
    public.is_portal_super_admin()
    OR lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

DROP POLICY IF EXISTS "Super admin inserts permissions" ON public.user_permissions;
CREATE POLICY "Super admin inserts permissions"
  ON public.user_permissions
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_portal_super_admin());

DROP POLICY IF EXISTS "Super admin updates permissions" ON public.user_permissions;
CREATE POLICY "Super admin updates permissions"
  ON public.user_permissions
  FOR UPDATE
  TO authenticated
  USING (public.is_portal_super_admin())
  WITH CHECK (public.is_portal_super_admin());

DROP POLICY IF EXISTS "Super admin deletes non-super-admin permissions" ON public.user_permissions;
CREATE POLICY "Super admin deletes non-super-admin permissions"
  ON public.user_permissions
  FOR DELETE
  TO authenticated
  USING (
    public.is_portal_super_admin()
    AND lower(email) <> 'ducndm5@fpt.edu.vn'
  );

-- Protected RPC to list Supabase Auth accounts (only non-secret metadata fields)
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

NOTIFY pgrst, 'reload schema';
