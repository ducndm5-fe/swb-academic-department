import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  DutyChangeItem,
  getMonthRange,
  HqDutyRosterRow,
  isIsoDateSunday,
} from '../utils/dutyRoster';

export interface FetchDutyRosterResult {
  rows: HqDutyRosterRow[];
  error: string | null;
}

export interface SaveDutyRosterResult {
  success: boolean;
  error: string | null;
}

/**
 * Reads HQ duty roster rows for the given year & month (1-12) from public.hq_duty_roster only.
 */
export async function fetchMonthDutyRoster(
  year: number,
  month: number
): Promise<FetchDutyRosterResult> {
  if (!isSupabaseConfigured()) {
    return {
      rows: [],
      error: 'Schedule unavailable',
    };
  }

  const { startDate, nextMonthStartDate } = getMonthRange(year, month);

  try {
    const { data, error } = await supabase
      .from('hq_duty_roster')
      .select('duty_date, officer, updated_by_email, created_at, updated_at')
      .gte('duty_date', startDate)
      .lt('duty_date', nextMonthStartDate)
      .order('duty_date', { ascending: true });

    if (error) {
      return {
        rows: [],
        error: 'Schedule unavailable',
      };
    }

    return {
      rows: (data as HqDutyRosterRow[] | null) ?? [],
      error: null,
    };
  } catch {
    return {
      rows: [],
      error: 'Schedule unavailable',
    };
  }
}

/**
 * Upserts only changed duty dates into public.hq_duty_roster (ON CONFLICT (duty_date) DO UPDATE).
 * Strictly writes only to public.hq_duty_roster and ignores any Sunday dates.
 */
export async function saveDutyRosterChanges(
  changes: DutyChangeItem[],
  updatedByEmail?: string | null
): Promise<SaveDutyRosterResult> {
  if (!isSupabaseConfigured()) {
    return {
      success: false,
      error: 'Could not save schedule',
    };
  }

  const validChanges = changes.filter((item) => !isIsoDateSunday(item.duty_date));
  if (validChanges.length === 0) {
    return { success: true, error: null };
  }

  const payload = validChanges.map((item) => ({
    duty_date: item.duty_date,
    officer: item.officer,
    updated_by_email: updatedByEmail ?? null,
  }));

  try {
    const { error } = await supabase
      .from('hq_duty_roster')
      .upsert(payload, { onConflict: 'duty_date' });

    if (error) {
      return {
        success: false,
        error: error.message || 'Could not save schedule',
      };
    }

    return {
      success: true,
      error: null,
    };
  } catch {
    return {
      success: false,
      error: 'Could not save schedule',
    };
  }
}
