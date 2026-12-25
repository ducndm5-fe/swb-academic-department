/**
 * Non-destructive client-side test switch to temporarily deactivate (block reads from)
 * legacy tables without deleting or altering anything in Supabase.
 *
 * Strictly affects: std_stt, std_inf, course_list, lecturer, aca_trans
 * Operational tables (sched_list, std_list, attendance, exemption, preterm_fail, ...)
 * remain active.
 */

export const LEGACY_HIDE_STORAGE_KEY = 'swb_disable_legacy_tables_v1';

export const LEGACY_HIDDEN_TABLES = [
  'std_stt',
  'std_inf',
  'course_list',
  'lecturer',
  'aca_trans',
] as const;

export type LegacyHiddenTableName = (typeof LEGACY_HIDDEN_TABLES)[number];

export interface BlockedLegacyReadEvent {
  id: number;
  table: LegacyHiddenTableName;
  context: string;
  at: string;
}

type Listener = () => void;

const listeners = new Set<Listener>();
const blockedEvents: BlockedLegacyReadEvent[] = [];
let nextEventId = 1;

function notify(): void {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function subscribeLegacyHideChanges(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isLegacyTablesHidden(): boolean {
  try {
    if (typeof window === 'undefined') return true;
    const raw = window.localStorage.getItem(LEGACY_HIDE_STORAGE_KEY);
    if (raw === null) return true;
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function setLegacyTablesHidden(hidden: boolean): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LEGACY_HIDE_STORAGE_KEY, hidden ? 'true' : 'false');
    }
  } catch {
    // Ignore storage errors
  }
  if (!hidden) {
    blockedEvents.length = 0;
  }
  notify();
}

export function recordBlockedLegacyRead(table: LegacyHiddenTableName, context: string): void {
  blockedEvents.unshift({
    id: nextEventId++,
    table,
    context,
    at: new Date().toLocaleTimeString('vi-VN', { hour12: false }),
  });
  if (blockedEvents.length > 50) {
    blockedEvents.length = 50;
  }
  notify();
}

export function getBlockedLegacyReads(): BlockedLegacyReadEvent[] {
  return blockedEvents.slice();
}

export function clearBlockedLegacyReads(): void {
  blockedEvents.length = 0;
  notify();
}
