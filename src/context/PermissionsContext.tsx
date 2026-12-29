import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ActiveTab } from '../types';
import { useAuth } from '../components/AuthGate';
import {
  AccessMode,
  DefaultAccessMode,
  isSuperAdminEmail,
  loadMyAccessPolicy,
} from '../services/adminPermissionsService';
import { NAV_SECTIONS } from '../navigation/routes';

export interface PermissionsContextType {
  isPermissionsLoaded: boolean;
  hasTable: boolean;
  isSuperAdmin: boolean;
  isSuspended: boolean;
  effectiveMode: AccessMode;
  defaultAccessMode: DefaultAccessMode;
  allowedTabs: Set<ActiveTab>;
  canAccessTab: (tabId: ActiveTab) => boolean;
  firstAllowedTab: ActiveTab | null;
  refreshPermissions: () => Promise<void>;
}

const PermissionsContext = createContext<PermissionsContextType | null>(null);

const ALL_ORDERED_TABS: ActiveTab[] = [
  ...NAV_SECTIONS.flatMap((s) => s.itemIds),
  'data_sync',
];

export const PermissionsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const auth = useAuth();
  const userEmail = auth.user?.email ?? null;
  const isSuperAdmin = isSuperAdminEmail(userEmail);

  const [isLoaded, setIsLoaded] = useState<boolean>(isSuperAdmin || !userEmail);
  const [hasTable, setHasTable] = useState<boolean>(true);
  const [defaultAccessMode, setDefaultAccessMode] = useState<DefaultAccessMode>('all');
  const [effectiveMode, setEffectiveMode] = useState<AccessMode>('all');
  const [isSuspended, setIsSuspended] = useState<boolean>(false);
  const [allowedTabs, setAllowedTabs] = useState<Set<ActiveTab>>(new Set());

  const refreshPermissions = useCallback(async () => {
    if (!userEmail || auth.isOfflineMode) {
      setHasTable(false);
      setDefaultAccessMode('all');
      setEffectiveMode('all');
      setIsSuspended(false);
      setAllowedTabs(new Set());
      setIsLoaded(true);
      return;
    }

    if (isSuperAdminEmail(userEmail)) {
      setHasTable(true);
      setDefaultAccessMode('all');
      setEffectiveMode('all');
      setIsSuspended(false);
      setAllowedTabs(new Set());
      setIsLoaded(true);
      return;
    }

    try {
      const policy = await loadMyAccessPolicy(userEmail);
      setHasTable(policy.hasTable);
      setDefaultAccessMode(policy.defaultAccessMode);

      if (!policy.hasTable) {
        setEffectiveMode('all');
        setIsSuspended(false);
        setAllowedTabs(new Set());
      } else if (policy.record) {
        setIsSuspended(!policy.record.is_active);
        setEffectiveMode(policy.record.access_mode);
        setAllowedTabs(new Set(policy.record.allowed_tabs));
      } else {
        setIsSuspended(false);
        setEffectiveMode(policy.defaultAccessMode);
        setAllowedTabs(new Set());
      }
    } catch {
      // Fail open only if RBAC table is unreachable during setup; never grant 'admin' tab.
      setEffectiveMode('all');
      setIsSuspended(false);
      setAllowedTabs(new Set());
    } finally {
      setIsLoaded(true);
    }
  }, [userEmail, auth.isOfflineMode]);

  useEffect(() => {
    setIsLoaded(false);
    void refreshPermissions();
  }, [refreshPermissions]);

  const canAccessTab = useCallback(
    (tabId: ActiveTab): boolean => {
      if (tabId === 'admin') {
        return isSuperAdmin;
      }
      if (isSuperAdmin) {
        return true;
      }
      if (!hasTable) {
        return true;
      }
      if (isSuspended) {
        return false;
      }
      if (effectiveMode === 'all') {
        return true;
      }
      if (effectiveMode === 'none') {
        return false;
      }
      return allowedTabs.has(tabId);
    },
    [isSuperAdmin, hasTable, isSuspended, effectiveMode, allowedTabs]
  );

  const firstAllowedTab = useMemo<ActiveTab | null>(() => {
    for (const tab of ALL_ORDERED_TABS) {
      if (canAccessTab(tab)) return tab;
    }
    return isSuperAdmin ? 'admin' : null;
  }, [canAccessTab, isSuperAdmin]);

  const value: PermissionsContextType = useMemo(
    () => ({
      isPermissionsLoaded: isLoaded,
      hasTable,
      isSuperAdmin,
      isSuspended,
      effectiveMode,
      defaultAccessMode,
      allowedTabs,
      canAccessTab,
      firstAllowedTab,
      refreshPermissions,
    }),
    [
      isLoaded,
      hasTable,
      isSuperAdmin,
      isSuspended,
      effectiveMode,
      defaultAccessMode,
      allowedTabs,
      canAccessTab,
      firstAllowedTab,
      refreshPermissions,
    ]
  );

  return <PermissionsContext.Provider value={value}>{children}</PermissionsContext.Provider>;
};

export function usePermissions(): PermissionsContextType {
  const ctx = useContext(PermissionsContext);
  if (!ctx) {
    throw new Error('usePermissions must be used within a PermissionsProvider');
  }
  return ctx;
}
