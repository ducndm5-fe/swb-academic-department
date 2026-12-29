/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { supabase } from '../lib/supabase';
import {
  LecturerRecord,
  ScheduleRecord,
  TeachingAdjustment,
  TeachingDeduction,
  TeachingManualSessionRecord,
  TeachingReportRecord,
  TeachingSession,
} from '../types/lecturerReport';
import {
  SPECIAL_LECTURER_MAPPING,
  KNOWN_LECTURER_FALLBACKS,
} from '../utils/lecturerReport/constants';
import {
  parseScheduleDate,
  formatDisplayDateVN,
  formatLocalDateToISO,
} from '../utils/lecturerReport/dateUtils';
import { fetchAll } from '../utils/supabaseLoader';
import { loadCorePeopleFull } from './coreAcademicService';

const LOCAL_STORAGE_REPORTS_KEY = 'swb_teaching_reports_local_v1';
const LOCAL_STORAGE_REPORT_SESSIONS_PREFIX = 'swb_teaching_report_sessions_';
const LOCAL_STORAGE_ADJUSTMENTS_KEY = 'swb_teaching_adjustments_local_v1';
const LOCAL_STORAGE_DEDUCTIONS_KEY = 'swb_teaching_deductions_local_v1';

export function toISODate(dmyOrIso: string): string {
  if (!dmyOrIso) return '';
  const trimmed = dmyOrIso.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  if (trimmed.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const parts = trimmed.split(/[\/\-\.]/);
  if (parts.length === 3) {
    const [d, m, y] = parts;
    return `${y.padStart(4, '0')}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return trimmed;
}

export function makeAdjustmentKey(
  lecturerUser: string,
  sessionDate: string | Date,
  className: string
): string {
  const cleanUser = (lecturerUser || '').toLowerCase().trim().split('@')[0];
  let isoDate = '';
  if (sessionDate instanceof Date && !isNaN(sessionDate.getTime())) {
    const y = sessionDate.getFullYear();
    const m = String(sessionDate.getMonth() + 1).padStart(2, '0');
    const d = String(sessionDate.getDate()).padStart(2, '0');
    isoDate = `${y}-${m}-${d}`;
  } else {
    isoDate = toISODate(String(sessionDate || ''));
  }
  const cleanClass = (className || '').trim();
  return `${cleanUser}::${isoDate}::${cleanClass}`;
}

export function makeDeductionKey(
  lecturerUser: string,
  sessionDate: string | Date,
  className: string
): string {
  return makeAdjustmentKey(lecturerUser, sessionDate, className);
}

export async function fetchTeachingAdjustments(): Promise<TeachingAdjustment[]> {
  try {
    const { data, error } = await supabase
      .from('teaching_adjustments')
      .select('*')
      .order('updated_at', { ascending: false });

    if (!error && data) {
      try {
        localStorage.setItem(LOCAL_STORAGE_ADJUSTMENTS_KEY, JSON.stringify(data));
      } catch {}
      return data as TeachingAdjustment[];
    }
    if (error) {
      console.warn('Supabase fetch teaching_adjustments error:', error);
    }
  } catch (err) {
    console.warn('Network error fetching teaching_adjustments:', err);
  }

  try {
    const local = localStorage.getItem(LOCAL_STORAGE_ADJUSTMENTS_KEY);
    if (local) return JSON.parse(local);
  } catch {}

  return [];
}

function updateLocalAdjustmentsCache(item: TeachingAdjustment) {
  try {
    const existing: TeachingAdjustment[] = JSON.parse(
      localStorage.getItem(LOCAL_STORAGE_ADJUSTMENTS_KEY) || '[]'
    );
    const k = makeAdjustmentKey(item.lecturer_local_user, item.session_date, item.class_name);
    const map = new Map<string, TeachingAdjustment>();
    for (const ex of existing) {
      map.set(makeAdjustmentKey(ex.lecturer_local_user, ex.session_date, ex.class_name), ex);
    }
    map.set(k, item);
    localStorage.setItem(LOCAL_STORAGE_ADJUSTMENTS_KEY, JSON.stringify(Array.from(map.values())));
  } catch {}
}

export async function upsertSingleTeachingAdjustment(
  adj: TeachingAdjustment,
  userEmail?: string,
  userId?: string
): Promise<{ success: boolean; error?: string }> {
  const cleanUser = adj.lecturer_local_user.toLowerCase().trim().split('@')[0];
  const dateIso = toISODate(adj.session_date);
  const className = adj.class_name.trim();
  const ot = Math.max(0, Number(adj.overtime_hours) || 0);
  const note = (adj.note || '').trim();
  const now = new Date().toISOString();

  const payload: any = {
    lecturer_local_user: cleanUser,
    session_date: dateIso,
    class_name: className,
    overtime_hours: ot,
    note: note || null,
    updated_by: userId || null,
    updated_by_email: userEmail || null,
    updated_at: now,
  };

  try {
    let { error } = await supabase
      .from('teaching_adjustments')
      .upsert([payload], { onConflict: 'lecturer_local_user,session_date,class_name' });

    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      delete payload.updated_by_email;
      const retry = await supabase
        .from('teaching_adjustments')
        .upsert([payload], { onConflict: 'lecturer_local_user,session_date,class_name' });
      error = retry.error;
    }

    if (error) {
      console.error('Supabase upsert single teaching_adjustment error:', error);
      return { success: false, error: error.message };
    }

    updateLocalAdjustmentsCache({ ...payload, updated_by_email: userEmail });
    await checkAndFlagStaleReports(cleanUser, dateIso, className, ot, note);

    return { success: true };
  } catch (err: any) {
    console.error('Network error upserting teaching_adjustment:', err);
    return { success: false, error: err?.message };
  }
}

export async function deleteTeachingAdjustment(
  id?: string,
  lecturerUser?: string,
  sessionDate?: string,
  className?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    let query = supabase.from('teaching_adjustments').delete();
    if (id) {
      query = query.eq('id', id);
    } else if (lecturerUser && sessionDate && className) {
      const cleanUser = lecturerUser.toLowerCase().trim().split('@')[0];
      query = query
        .eq('lecturer_local_user', cleanUser)
        .eq('session_date', toISODate(sessionDate))
        .eq('class_name', className.trim());
    }

    const { error } = await query;
    if (error) {
      return { success: false, error: error.message };
    }

    if (lecturerUser && sessionDate && className) {
      const k = makeAdjustmentKey(lecturerUser, sessionDate, className);
      try {
        const existing: TeachingAdjustment[] = JSON.parse(
          localStorage.getItem(LOCAL_STORAGE_ADJUSTMENTS_KEY) || '[]'
        );
        const filtered = existing.filter(
          (item) => makeAdjustmentKey(item.lecturer_local_user, item.session_date, item.class_name) !== k
        );
        localStorage.setItem(LOCAL_STORAGE_ADJUSTMENTS_KEY, JSON.stringify(filtered));
      } catch {}

      await checkAndFlagStaleReports(lecturerUser, sessionDate, className, 0, '');
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
}

export async function fetchTeachingDeductions(): Promise<TeachingDeduction[]> {
  try {
    const { data, error } = await supabase
      .from('teaching_deductions')
      .select('*')
      .order('updated_at', { ascending: false });

    if (!error && data) {
      try {
        localStorage.setItem(LOCAL_STORAGE_DEDUCTIONS_KEY, JSON.stringify(data));
      } catch {}
      return data as TeachingDeduction[];
    }
    if (error) {
      console.warn('Supabase fetch teaching_deductions error:', error);
    }
  } catch (err) {
    console.warn('Network error fetching teaching_deductions:', err);
  }

  try {
    const local = localStorage.getItem(LOCAL_STORAGE_DEDUCTIONS_KEY);
    if (local) return JSON.parse(local);
  } catch {}

  return [];
}

function updateLocalDeductionsCache(item: TeachingDeduction) {
  try {
    const existing: TeachingDeduction[] = JSON.parse(
      localStorage.getItem(LOCAL_STORAGE_DEDUCTIONS_KEY) || '[]'
    );
    const k = makeDeductionKey(item.lecturer_local_user, item.session_date, item.class_name);
    const map = new Map<string, TeachingDeduction>();
    for (const ex of existing) {
      map.set(makeDeductionKey(ex.lecturer_local_user, ex.session_date, ex.class_name), ex);
    }
    map.set(k, item);
    localStorage.setItem(LOCAL_STORAGE_DEDUCTIONS_KEY, JSON.stringify(Array.from(map.values())));
  } catch {}
}

export async function upsertSingleTeachingDeduction(
  ded: TeachingDeduction,
  userEmail?: string,
  userId?: string
): Promise<{ success: boolean; error?: string }> {
  const cleanUser = ded.lecturer_local_user.toLowerCase().trim().split('@')[0];
  const dateIso = toISODate(ded.session_date);
  const className = ded.class_name.trim();
  const officialHours = Math.max(0, Number(ded.official_hours) || 0);
  const note = (ded.note || '').trim();
  const now = new Date().toISOString();

  const payload: any = {
    lecturer_local_user: cleanUser,
    lecturer_full_name: ded.lecturer_full_name || null,
    session_date: dateIso,
    class_name: className,
    official_hours: officialHours,
    note: note || null,
    source_sched_id: ded.source_sched_id || null,
    updated_by: userId || null,
    updated_by_email: userEmail || null,
    updated_at: now,
  };

  try {
    let { error } = await supabase
      .from('teaching_deductions')
      .upsert([payload], { onConflict: 'lecturer_local_user,session_date,class_name' });

    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      delete payload.updated_by_email;
      const retry = await supabase
        .from('teaching_deductions')
        .upsert([payload], { onConflict: 'lecturer_local_user,session_date,class_name' });
      error = retry.error;
    }

    if (error) {
      console.error('Supabase upsert single teaching_deduction error:', error);
      return { success: false, error: error.message };
    }

    updateLocalDeductionsCache({ ...payload, updated_by_email: userEmail });
    await checkAndFlagStaleDeductionReports(cleanUser, dateIso, className, true);

    return { success: true };
  } catch (err: any) {
    console.error('Network error upserting teaching_deduction:', err);
    return { success: false, error: err?.message };
  }
}

export async function deleteTeachingDeduction(
  id?: string,
  lecturerUser?: string,
  sessionDate?: string,
  className?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    let query = supabase.from('teaching_deductions').delete();
    let targetUser = lecturerUser;
    let targetDate = sessionDate;
    let targetClass = className;

    if (id) {
      const { data: existing } = await supabase
        .from('teaching_deductions')
        .select('*')
        .eq('id', id)
        .single();
      if (existing) {
        targetUser = existing.lecturer_local_user;
        targetDate = existing.session_date;
        targetClass = existing.class_name;
      }
      query = query.eq('id', id);
    } else if (lecturerUser && sessionDate && className) {
      const cleanUser = lecturerUser.toLowerCase().trim().split('@')[0];
      targetUser = cleanUser;
      query = query
        .eq('lecturer_local_user', cleanUser)
        .eq('session_date', toISODate(sessionDate))
        .eq('class_name', className.trim());
    }

    const { error } = await query;
    if (error) {
      return { success: false, error: error.message };
    }

    if (targetUser && targetDate && targetClass) {
      const k = makeDeductionKey(targetUser, targetDate, targetClass);
      try {
        const existing: TeachingDeduction[] = JSON.parse(
          localStorage.getItem(LOCAL_STORAGE_DEDUCTIONS_KEY) || '[]'
        );
        const filtered = existing.filter(
          (item) => makeDeductionKey(item.lecturer_local_user, item.session_date, item.class_name) !== k
        );
        localStorage.setItem(LOCAL_STORAGE_DEDUCTIONS_KEY, JSON.stringify(filtered));
      } catch {}

      await checkAndFlagStaleDeductionReports(targetUser, targetDate, targetClass, false);
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
}

export async function checkAndFlagStaleDeductionReports(
  lecturerUser: string,
  sessionDate: string,
  className: string,
  isExcludedNow: boolean
): Promise<void> {
  try {
    const cleanUser = lecturerUser.toLowerCase().trim().split('@')[0];
    const dateIso = toISODate(sessionDate);
    const cleanClass = className.trim();

    const { data: sessions, error } = await supabase
      .from('teaching_report_sessions')
      .select('report_id, is_excluded, note')
      .eq('lecturer_local_user', cleanUser)
      .eq('session_date', dateIso)
      .eq('class_name', cleanClass);

    if (error || !sessions || sessions.length === 0) return;

    const staleReportIds = new Set<string>();
    for (const s of sessions) {
      const reportExcluded = Boolean(s.is_excluded);
      if (reportExcluded !== isExcludedNow) {
        staleReportIds.add(s.report_id);
      }
    }

    if (staleReportIds.size === 0) return;

    const reason = isExcludedNow
      ? `Thay đổi trừ giờ: ${cleanUser} (${dateIso}, lớp ${cleanClass}) đã bị ẩn khỏi giờ chính thức`
      : `Khôi phục ca dạy: ${cleanUser} (${dateIso}, lớp ${cleanClass}) đã được khôi phục vào giờ chính thức`;

    for (const repId of staleReportIds) {
      await supabase
        .from('teaching_reports')
        .update({
          is_stale: true,
          stale_reason: reason,
        })
        .eq('id', repId);
    }
  } catch (err) {
    console.warn('Error checking stale reports for deduction:', err);
  }
}

export async function checkAndFlagStaleReports(
  lecturerUser: string,
  sessionDate: string,
  className: string,
  newOt: number,
  newNote: string
): Promise<void> {
  try {
    const cleanUser = lecturerUser.toLowerCase().trim().split('@')[0];
    const dateIso = toISODate(sessionDate);
    const cleanClass = className.trim();

    const { data: sessions, error } = await supabase
      .from('teaching_report_sessions')
      .select('report_id, overtime_hours, note')
      .eq('lecturer_local_user', cleanUser)
      .eq('session_date', dateIso)
      .eq('class_name', cleanClass);

    if (error || !sessions || sessions.length === 0) return;

    const staleReportIds = new Set<string>();
    for (const s of sessions) {
      const sessOt = Number(s.overtime_hours) || 0;
      const sessNote = (s.note || '').trim();
      if (Math.abs(sessOt - newOt) > 0.001 || sessNote !== (newNote || '').trim()) {
        staleReportIds.add(s.report_id);
      }
    }

    if (staleReportIds.size === 0) return;

    const reason = `Thay đổi COD: ${cleanUser} (${dateIso}, lớp ${cleanClass}) hiện là ${newOt}h`;

    for (const repId of staleReportIds) {
      await supabase
        .from('teaching_reports')
        .update({
          is_stale: true,
          stale_reason: reason,
        })
        .eq('id', repId);
    }
  } catch (err) {
    console.warn('Error checking stale reports:', err);
  }
}

export async function loadReportStaleComparison(
  reportId: string
): Promise<{ diffs: any[]; reportName: string; currentTotal: number; newTotal: number }> {
  try {
    const { data: rep } = await supabase
      .from('teaching_reports')
      .select('id, name, total_official, total_overtime, total_hours')
      .eq('id', reportId)
      .single();

    const { data: sessions } = await supabase
      .from('teaching_report_sessions')
      .select('*')
      .eq('report_id', reportId);

    const [{ data: adjustments }, { data: deductions }] = await Promise.all([
      supabase.from('teaching_adjustments').select('*'),
      supabase.from('teaching_deductions').select('*'),
    ]);

    const adjMap = new Map<string, TeachingAdjustment>();
    for (const a of adjustments || []) {
      const k = makeAdjustmentKey(a.lecturer_local_user, a.session_date, a.class_name);
      adjMap.set(k, a);
    }

    const dedMap = new Map<string, TeachingDeduction>();
    for (const d of deductions || []) {
      const k = makeDeductionKey(d.lecturer_local_user, d.session_date, d.class_name);
      dedMap.set(k, d);
    }

    const diffs: any[] = [];
    let newTotalOvertime = 0;
    let newTotalOfficial = 0;

    for (const s of sessions || []) {
      const sessOt = Number(s.overtime_hours) || 0;
      const sessNote = (s.note || '').trim();
      const sessOfficial = Number(s.official_hours) || 0;
      const isExcludedInReport = Boolean(s.is_excluded);

      if (s.is_manual) {
        if (!isExcludedInReport) {
          newTotalOfficial += sessOfficial;
        }
        newTotalOvertime += sessOt;
        continue;
      }

      const k = makeAdjustmentKey(s.lecturer_local_user, s.session_date, s.class_name);
      const globalAdj = adjMap.get(k);
      const globalOt = globalAdj ? Number(globalAdj.overtime_hours) || 0 : 0;
      const globalNote = globalAdj ? (globalAdj.note || '').trim() : '';

      const isExcludedInGlobal = Boolean(dedMap.has(k));

      if (Math.abs(sessOt - globalOt) > 0.001 || sessNote !== globalNote) {
        diffs.push({
          sessionId: s.id,
          lecturerUser: s.lecturer_local_user,
          lecturerName: s.lecturer_full_name || s.lecturer_local_user,
          sessionDate: s.session_date,
          className: s.class_name,
          reportOvertime: sessOt,
          globalOvertime: globalOt,
          reportNote: sessNote,
          globalNote: globalNote,
          diffHours: globalOt - sessOt,
          diffType: 'overtime',
        });
      }

      if (isExcludedInReport !== isExcludedInGlobal) {
        const dedRecord = dedMap.get(k);
        diffs.push({
          sessionId: s.id,
          lecturerUser: s.lecturer_local_user,
          lecturerName: s.lecturer_full_name || s.lecturer_local_user,
          sessionDate: s.session_date,
          className: s.class_name,
          reportOvertime: sessOt,
          globalOvertime: sessOt,
          reportNote: isExcludedInReport ? 'Đã bị ẩn trong báo cáo' : 'Đang tính chính thức',
          globalNote: isExcludedInGlobal
            ? `Bị trừ giờ (Lý do: ${dedRecord?.note || 'Ẩn khỏi biên bản'})`
            : 'Được khôi phục tính giờ chính thức',
          diffHours: isExcludedInGlobal ? -sessOfficial : sessOfficial,
          diffType: 'deduction',
          isExcludedInReport,
          isExcludedInGlobal,
          officialHours: sessOfficial,
        });
      }

      if (!isExcludedInGlobal) {
        newTotalOfficial += sessOfficial;
      }
      newTotalOvertime += globalOt;
    }

    const currentTotal = Number(rep?.total_hours) || 0;
    const newTotal = newTotalOfficial + newTotalOvertime;

    return {
      diffs,
      reportName: rep?.name || 'Báo cáo',
      currentTotal,
      newTotal,
    };
  } catch (err) {
    console.error('Error loading report comparison:', err);
    return { diffs: [], reportName: 'Báo cáo', currentTotal: 0, newTotal: 0 };
  }
}

export async function acceptReportUpdate(
  reportId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { data: sessions, error: sErr } = await supabase
      .from('teaching_report_sessions')
      .select('*')
      .eq('report_id', reportId);

    if (sErr || !sessions) {
      return { success: false, error: sErr?.message || 'Không tìm thấy sessions' };
    }

    const [{ data: adjustments }, { data: deductions }] = await Promise.all([
      supabase.from('teaching_adjustments').select('*'),
      supabase.from('teaching_deductions').select('*'),
    ]);

    const adjMap = new Map<string, TeachingAdjustment>();
    for (const a of adjustments || []) {
      const k = makeAdjustmentKey(a.lecturer_local_user, a.session_date, a.class_name);
      adjMap.set(k, a);
    }

    const dedMap = new Map<string, TeachingDeduction>();
    for (const d of deductions || []) {
      const k = makeDeductionKey(d.lecturer_local_user, d.session_date, d.class_name);
      dedMap.set(k, d);
    }

    let newTotalOvertime = 0;
    let newTotalOfficial = 0;

    for (const s of sessions) {
      const sessOfficial = Number(s.official_hours) || 0;
      if (s.is_manual) {
        if (!Boolean(s.is_excluded)) {
          newTotalOfficial += sessOfficial;
        }
        newTotalOvertime += Number(s.overtime_hours) || 0;
        continue;
      }

      const k = makeAdjustmentKey(s.lecturer_local_user, s.session_date, s.class_name);
      const globalAdj = adjMap.get(k);
      const globalOt = globalAdj ? Number(globalAdj.overtime_hours) || 0 : 0;
      const globalNote = globalAdj ? (globalAdj.note || '') : (s.note || '');
      const isExcludedInGlobal = Boolean(dedMap.has(k));

      if (!isExcludedInGlobal) {
        newTotalOfficial += sessOfficial;
      }
      newTotalOvertime += globalOt;

      await supabase
        .from('teaching_report_sessions')
        .update({
          overtime_hours: globalOt,
          note: globalNote,
          is_excluded: isExcludedInGlobal,
          updated_at: new Date().toISOString(),
        })
        .eq('id', s.id);
    }

    const newTotalHours = newTotalOfficial + newTotalOvertime;

    const { error: repErr } = await supabase
      .from('teaching_reports')
      .update({
        total_official: newTotalOfficial,
        total_overtime: newTotalOvertime,
        total_hours: newTotalHours,
        is_stale: false,
        stale_reason: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', reportId);

    if (repErr) {
      return { success: false, error: repErr.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
}

export async function saveTeachingAdjustments(
  adjustments: TeachingAdjustment[]
): Promise<{ success: boolean; error?: string }> {
  if (!adjustments || adjustments.length === 0) return { success: true };

  try {
    const { error } = await supabase
      .from('teaching_adjustments')
      .upsert(adjustments, {
        onConflict: 'lecturer_local_user,session_date,class_name',
      });

    if (error) {
      console.error('Supabase save teaching_adjustments error:', error);
      return { success: false, error: error.message };
    }

    try {
      const existing: TeachingAdjustment[] = JSON.parse(
        localStorage.getItem(LOCAL_STORAGE_ADJUSTMENTS_KEY) || '[]'
      );
      const map = new Map<string, TeachingAdjustment>();
      for (const item of existing) {
        const k = makeAdjustmentKey(item.lecturer_local_user, item.session_date, item.class_name);
        map.set(k, item);
      }
      for (const item of adjustments) {
        const k = makeAdjustmentKey(item.lecturer_local_user, item.session_date, item.class_name);
        map.set(k, item);
      }
      localStorage.setItem(
        LOCAL_STORAGE_ADJUSTMENTS_KEY,
        JSON.stringify(Array.from(map.values()))
      );
    } catch {}

    return { success: true };
  } catch (err: any) {
    console.error('Network error saving teaching_adjustments:', err);
    return { success: false, error: err?.message };
  }
}

function normalizeLecturerHandleKey(raw?: string | null): string {
  if (!raw) return '';
  return String(raw).toLowerCase().trim().split('@')[0].trim();
}

function normalizeLecturerNameKey(name?: string | null): string {
  if (!name) return '';
  return String(name)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/\b(mr|ms|mrs|dr|prof)\.?\s*/gi, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function pickPreferredMajor(a?: string, b?: string): string | undefined {
  const cleanA = (a || '').trim();
  const cleanB = (b || '').trim();
  if (cleanA.toUpperCase() === 'GC') return 'GC';
  if (cleanB.toUpperCase() === 'GC') return 'GC';
  return cleanA || cleanB || undefined;
}

export async function fetchLecturersFromSupabase(): Promise<LecturerRecord[]> {
  const corePeopleRes = await loadCorePeopleFull();
  const rows: any[] = corePeopleRes.rows;

  const dbByHandle = new Map<string, LecturerRecord>();
  const dbByName = new Map<string, LecturerRecord>();
  const lecturerMap = new Map<string, LecturerRecord>();

  for (const row of rows) {
    const candidates = Array.from(
      new Set(
        [
          normalizeLecturerHandleKey(row.local_user),
          normalizeLecturerHandleKey(row.email_fpt),
          normalizeLecturerHandleKey(row.email),
          normalizeLecturerHandleKey(row.email_au),
        ].filter(Boolean)
      )
    );

    const rawFullName = String(row.full_name || row.name || '').trim();
    const normName = normalizeLecturerNameKey(rawFullName);
    const fallbackSlug = normName ? normName.replace(/\s+/g, '.') : '';
    const primaryUser = candidates[0] || fallbackSlug;
    if (!primaryUser && !rawFullName) continue;

    const majorVal = row.major != null ? String(row.major).trim() || undefined : undefined;
    const hasRealDbName =
      Boolean(rawFullName) && normalizeLecturerHandleKey(rawFullName) !== primaryUser;
    const fallbackName = KNOWN_LECTURER_FALLBACKS[primaryUser];
    const resolvedFullName = hasRealDbName ? rawFullName : fallbackName || rawFullName || primaryUser;
    const allAliases = Array.from(new Set([...candidates, primaryUser].filter(Boolean)));

    const record: LecturerRecord = {
      id: row.id,
      stt: row.stt,
      fullName: resolvedFullName,
      localUser: primaryUser,
      email: row.email || undefined,
      emailAu: row.email_au || undefined,
      emailFpt: row.email_fpt || undefined,
      major: majorVal,
      phone: row.phone || undefined,
      title: row.title || undefined,
      academicRank: row.academic_rank || undefined,
      rate: row.rate,
      fulltimeParttime: row.fulltime_parttime || undefined,
      aliases: allAliases,
      isFallback: !hasRealDbName && Boolean(fallbackName),
    };

    const existingPrimary = lecturerMap.get(primaryUser);
    if (!existingPrimary) {
      lecturerMap.set(primaryUser, record);
    } else {
      const recordHasRealName =
        Boolean(record.fullName) && normalizeLecturerHandleKey(record.fullName) !== primaryUser;
      const keepExistingName = !recordHasRealName && Boolean(existingPrimary.fullName);
      lecturerMap.set(primaryUser, {
        ...existingPrimary,
        ...record,
        fullName: keepExistingName ? existingPrimary.fullName : record.fullName,
        major: pickPreferredMajor(existingPrimary.major, record.major),
        emailFpt: record.emailFpt || existingPrimary.emailFpt,
        email: record.email || existingPrimary.email,
        emailAu: record.emailAu || existingPrimary.emailAu,
        aliases: Array.from(new Set([...(existingPrimary.aliases || []), ...allAliases])),
        isFallback: existingPrimary.isFallback === false || record.isFallback === false ? false : Boolean(record.isFallback || existingPrimary.isFallback),
      });
    }

    for (const alias of allAliases) {
      const prevHandle = dbByHandle.get(alias);
      if (!prevHandle) {
        dbByHandle.set(alias, record);
      } else {
        dbByHandle.set(alias, {
          ...prevHandle,
          ...record,
          major: pickPreferredMajor(prevHandle.major, record.major),
          aliases: Array.from(new Set([...(prevHandle.aliases || []), ...allAliases])),
          isFallback:
            prevHandle.isFallback === false || record.isFallback === false
              ? false
              : Boolean(record.isFallback || prevHandle.isFallback),
        });
      }
    }

    if (normName && normName !== primaryUser) {
      const prevByName = dbByName.get(normName);
      if (!prevByName) {
        dbByName.set(normName, record);
      } else {
        dbByName.set(normName, {
          ...prevByName,
          ...record,
          major: pickPreferredMajor(prevByName.major, record.major),
          emailFpt: prevByName.emailFpt || record.emailFpt,
          email: prevByName.email || record.email,
          emailAu: prevByName.emailAu || record.emailAu,
          aliases: Array.from(new Set([...(prevByName.aliases || []), ...allAliases])),
          isFallback:
            prevByName.isFallback === false || record.isFallback === false
              ? false
              : Boolean(record.isFallback || prevByName.isFallback),
        });
      }
    }
  }

  for (const [user, name] of Object.entries(KNOWN_LECTURER_FALLBACKS)) {
    const cleanUser = normalizeLecturerHandleKey(user);
    if (!cleanUser) continue;
    const matchedDb = dbByHandle.get(cleanUser) || dbByName.get(normalizeLecturerNameKey(name));
    const existing = lecturerMap.get(cleanUser);
    if (!existing) {
      const matchedHasRealDb =
        Boolean(matchedDb?.fullName) &&
        matchedDb?.isFallback === false &&
        normalizeLecturerHandleKey(matchedDb.fullName) !== cleanUser;
      lecturerMap.set(cleanUser, {
        ...(matchedDb || {}),
        localUser: cleanUser,
        fullName: matchedHasRealDb ? matchedDb!.fullName : name,
        major: matchedDb?.major,
        aliases: Array.from(new Set([cleanUser, ...(matchedDb?.aliases || [])])),
        isFallback: !matchedHasRealDb,
      });
    } else {
      const existingHasRealDb =
        Boolean(existing.fullName) &&
        existing.isFallback === false &&
        normalizeLecturerHandleKey(existing.fullName) !== cleanUser;
      lecturerMap.set(cleanUser, {
        ...existing,
        fullName: existingHasRealDb ? existing.fullName : name,
        major: pickPreferredMajor(existing.major, matchedDb?.major),
        aliases: Array.from(new Set([cleanUser, ...(existing.aliases || []), ...(matchedDb?.aliases || [])])),
        isFallback: !existingHasRealDb,
      });
    }
  }

  for (const [user, spec] of Object.entries(SPECIAL_LECTURER_MAPPING)) {
    const cleanUser = normalizeLecturerHandleKey(user);
    if (!cleanUser) continue;
    const matchedDb =
      dbByHandle.get(cleanUser) || dbByName.get(normalizeLecturerNameKey(spec.fullName));
    const existing = lecturerMap.get(cleanUser);
    const hasDbRecord =
      (existing && existing.isFallback === false) ||
      (matchedDb && matchedDb.isFallback === false);
    lecturerMap.set(cleanUser, {
      ...(matchedDb || {}),
      ...(existing || {}),
      localUser: cleanUser,
      fullName: spec.fullName,
      emailFpt: spec.emailFpt || existing?.emailFpt || matchedDb?.emailFpt,
      email: existing?.email || matchedDb?.email,
      emailAu: existing?.emailAu || matchedDb?.emailAu,
      title: spec.title || existing?.title || matchedDb?.title,
      major: pickPreferredMajor(existing?.major, matchedDb?.major),
      aliases: Array.from(
        new Set([cleanUser, ...(existing?.aliases || []), ...(matchedDb?.aliases || [])])
      ),
      isFallback: !hasDbRecord,
    });
  }

  return Array.from(lecturerMap.values()).sort((a, b) => {
    const aFallback = a.isFallback ? 1 : 0;
    const bFallback = b.isFallback ? 1 : 0;
    if (aFallback !== bFallback) return aFallback - bFallback;
    return a.fullName.localeCompare(b.fullName);
  });
}

export async function fetchSchedulesFromSupabase(
  fromDate: string,
  toDate: string
): Promise<{ schedules: ScheduleRecord[]; source: string }> {
  try {
    const PAGE_SIZE = 1000;
    let allSchedData: any[] = [];
    let page = 0;
    let hasMore = true;
    let schedError: any = null;

    while (hasMore) {
      const from = page * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;

      let query = supabase
        .from('sched_list')
        .select('*')
        .order('id', { ascending: true })
        .range(from, to);

      if (fromDate) {
        query = query.gte('date', fromDate);
      }
      if (toDate) {
        query = query.lte('date', toDate);
      }

      const { data, error } = await query;
      if (error) {
        schedError = error;
        console.warn(`Error fetching sched_list page ${page}:`, error);
        break;
      }

      if (data && data.length > 0) {
        allSchedData = allSchedData.concat(data);
        if (data.length < PAGE_SIZE) {
          hasMore = false;
        } else {
          page++;
        }
      } else {
        hasMore = false;
      }
    }

    if (!schedError && allSchedData.length > 0) {
      const schedules: ScheduleRecord[] = allSchedData.map((row) => {
        const { date, formatted } = parseScheduleDate(row.date);
        return {
          id: String(row.id),
          semester: row.semester || undefined,
          year: row.year || undefined,
          half: row.half || undefined,
          className: row.class || row.class_name,
          desc: row.desc,
          dateRaw: row.date,
          parsedDate: date || (row.date ? new Date(row.date) : null),
          dateFormatted: formatted || String(row.date),
          slot: row.slot || 'S1',
          lecturer1: (row.lecturer1 || '').toLowerCase().trim().split('@')[0],
          lecturer2: row.lecturer2
            ? row.lecturer2.toLowerCase().trim().split('@')[0]
            : undefined,
          room: row.room,
          lecSequence: row.lec_sequence,
        };
      });

      const countFormatted = schedules.length.toLocaleString('vi-VN');
      const fromFormatted = formatDisplayDateVN(fromDate);
      const toFormatted = formatDisplayDateVN(toDate);
      const source = `sched_list: ${countFormatted} buổi, từ ${fromFormatted} đến ${toFormatted}`;

      return { schedules, source };
    }

    return {
      schedules: [],
      source: 'Không có lịch học trong khoảng ngày đã chọn',
    };
  } catch (err: any) {
    console.error('Error fetching schedules from Supabase:', err);
    return { schedules: [], source: 'Lỗi kết nối Supabase' };
  }
}

export function manualRecordToTeachingSession(row: TeachingManualSessionRecord): TeachingSession {
  const cleanUser = (row.lecturer_local_user || '').toLowerCase().trim().split('@')[0];
  const dateIso = toISODate(row.session_date);
  const { date, formatted } = parseScheduleDate(dateIso);
  const parsedDate = date || (dateIso ? new Date(`${dateIso}T00:00:00`) : new Date());
  const slots = Array.isArray(row.slots) && row.slots.length > 0
    ? row.slots
    : [row.class_name === 'GENERAL' ? 'GENERAL' : 'COD'];

  return {
    id: `manual_${row.id}`,
    manualSessionId: row.id,
    lecturerUser: cleanUser,
    dateFormatted: formatted || formatDisplayDateVN(dateIso).replace(/\//g, '-'),
    parsedDate,
    className: row.class_name,
    slots,
    officialHours: 0,
    overtimeHours: Number(row.overtime_hours) || 0,
    note: row.note || '',
    isManual: true,
    isExcluded: false,
  };
}

export async function fetchManualSessionsFromSupabase(
  fromDate?: string,
  toDate?: string
): Promise<{ sessions: TeachingSession[]; records: TeachingManualSessionRecord[]; error?: string }> {
  try {
    const PAGE_SIZE = 1000;
    let allRows: TeachingManualSessionRecord[] = [];
    let page = 0;
    let hasMore = true;

    while (hasMore) {
      const from = page * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;

      let query = supabase
        .from('teaching_manual_sessions')
        .select('*')
        .eq('is_deleted', false)
        .order('session_date', { ascending: false })
        .order('created_at', { ascending: true })
        .range(from, to);

      if (fromDate) {
        query = query.gte('session_date', toISODate(fromDate));
      }
      if (toDate) {
        query = query.lte('session_date', toISODate(toDate));
      }

      const { data, error } = await query;
      if (error) {
        console.warn('Supabase fetch teaching_manual_sessions error:', error);
        return { sessions: [], records: [], error: error.message };
      }

      if (data && data.length > 0) {
        allRows = allRows.concat(data as TeachingManualSessionRecord[]);
        if (data.length < PAGE_SIZE) {
          hasMore = false;
        } else {
          page++;
        }
      } else {
        hasMore = false;
      }
    }

    const sessions = allRows.map(manualRecordToTeachingSession);
    return { sessions, records: allRows };
  } catch (err: any) {
    console.warn('Network error fetching teaching_manual_sessions:', err);
    return { sessions: [], records: [], error: err?.message || 'Lỗi kết nối Supabase' };
  }
}

export async function createManualSession(input: {
  lecturer_local_user: string;
  session_date: string;
  class_name: string;
  slots: string[];
  overtime_hours: number;
  note?: string | null;
}): Promise<{
  success: boolean;
  session?: TeachingSession;
  record?: TeachingManualSessionRecord;
  error?: string;
}> {
  try {
    const { data: authData } = await supabase.auth.getSession();
    const currentUser = authData?.session?.user;
    if (!currentUser) {
      return {
        success: false,
        error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để lưu ca thủ công.',
      };
    }

    const cleanUser = input.lecturer_local_user.toLowerCase().trim().split('@')[0];
    const dateIso = toISODate(input.session_date);
    const className = input.class_name.trim();
    const slots = Array.isArray(input.slots) && input.slots.length > 0
      ? input.slots.map((s) => s.trim()).filter(Boolean)
      : [className === 'GENERAL' ? 'GENERAL' : 'COD'];
    const overtimeHours = Math.max(0, Number(input.overtime_hours) || 0);
    const note = (input.note || '').trim() || null;

    const payload = {
      lecturer_local_user: cleanUser,
      session_date: dateIso,
      class_name: className,
      slots,
      overtime_hours: overtimeHours,
      note,
      created_by: currentUser.id,
      created_by_email: currentUser.email || null,
      is_deleted: false,
    };

    const { data, error } = await supabase
      .from('teaching_manual_sessions')
      .insert([payload])
      .select('*')
      .single();

    if (error || !data) {
      console.error('Supabase insert teaching_manual_sessions error:', error);
      return {
        success: false,
        error: error?.message || 'Không thể lưu ca thủ công lên Supabase',
      };
    }

    const record = data as TeachingManualSessionRecord;
    return {
      success: true,
      record,
      session: manualRecordToTeachingSession(record),
    };
  } catch (err: any) {
    console.error('Error creating manual session:', err);
    return {
      success: false,
      error: err?.message || 'Lỗi mạng khi lưu ca thủ công',
    };
  }
}

export async function updateManualSession(
  manualSessionId: string,
  patch: Partial<
    Pick<
      TeachingManualSessionRecord,
      'lecturer_local_user' | 'session_date' | 'class_name' | 'slots' | 'overtime_hours' | 'note'
    >
  >
): Promise<{
  success: boolean;
  session?: TeachingSession;
  record?: TeachingManualSessionRecord;
  error?: string;
}> {
  try {
    const { data: authData } = await supabase.auth.getSession();
    if (!authData?.session?.user) {
      return {
        success: false,
        error: 'Vui lòng đăng nhập để cập nhật ca thủ công.',
      };
    }

    const updatePayload: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (patch.lecturer_local_user !== undefined) {
      updatePayload.lecturer_local_user = patch.lecturer_local_user.toLowerCase().trim().split('@')[0];
    }
    if (patch.session_date !== undefined) {
      updatePayload.session_date = toISODate(patch.session_date);
    }
    if (patch.class_name !== undefined) {
      updatePayload.class_name = patch.class_name.trim();
    }
    if (patch.slots !== undefined) {
      updatePayload.slots = patch.slots.map((s) => s.trim()).filter(Boolean);
    }
    if (patch.overtime_hours !== undefined) {
      updatePayload.overtime_hours = Math.max(0, Number(patch.overtime_hours) || 0);
    }
    if (patch.note !== undefined) {
      updatePayload.note = (patch.note || '').trim() || null;
    }

    const { data, error } = await supabase
      .from('teaching_manual_sessions')
      .update(updatePayload)
      .eq('id', manualSessionId)
      .eq('is_deleted', false)
      .select('*')
      .single();

    if (error || !data) {
      console.error('Supabase update teaching_manual_sessions error:', error);
      return {
        success: false,
        error: error?.message || 'Không thể cập nhật ca thủ công',
      };
    }

    const record = data as TeachingManualSessionRecord;
    return {
      success: true,
      record,
      session: manualRecordToTeachingSession(record),
    };
  } catch (err: any) {
    console.error('Error updating manual session:', err);
    return {
      success: false,
      error: err?.message || 'Lỗi mạng khi cập nhật ca thủ công',
    };
  }
}

export async function softDeleteManualSession(
  manualSessionId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { data: authData } = await supabase.auth.getSession();
    if (!authData?.session?.user) {
      return {
        success: false,
        error: 'Vui lòng đăng nhập để xóa ca thủ công.',
      };
    }

    const { error } = await supabase
      .from('teaching_manual_sessions')
      .update({
        is_deleted: true,
        updated_at: new Date().toISOString(),
      })
      .eq('id', manualSessionId);

    if (error) {
      console.error('Supabase soft-delete teaching_manual_sessions error:', error);
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    console.error('Error soft-deleting manual session:', err);
    return { success: false, error: err?.message || 'Lỗi mạng khi xóa ca thủ công' };
  }
}

export async function migrateLegacyManualSessionsFromReports(): Promise<{
  success: boolean;
  migratedCount: number;
  skippedCount: number;
  error?: string;
}> {
  try {
    const { data: authData } = await supabase.auth.getSession();
    const currentUser = authData?.session?.user;
    if (!currentUser) {
      return {
        success: false,
        migratedCount: 0,
        skippedCount: 0,
        error: 'Vui lòng đăng nhập để thực hiện khôi phục dữ liệu.',
      };
    }

    const [{ data: legacyRows, error: legErr }, existingRes] = await Promise.all([
      supabase
        .from('teaching_report_sessions')
        .select('*')
        .eq('is_manual', true),
      fetchManualSessionsFromSupabase(),
    ]);

    if (legErr) {
      return { success: false, migratedCount: 0, skippedCount: 0, error: legErr.message };
    }
    if (existingRes.error) {
      return { success: false, migratedCount: 0, skippedCount: 0, error: existingRes.error };
    }

    const fingerprint = (u: string, d: string, c: string, ot: number, n?: string | null) =>
      `${u.toLowerCase().trim().split('@')[0]}::${toISODate(d)}::${c.trim()}::${Number(ot) || 0}::${(n || '').trim()}`;

    const seen = new Set<string>(
      existingRes.records.map((r) =>
        fingerprint(r.lecturer_local_user, r.session_date, r.class_name, r.overtime_hours, r.note)
      )
    );

    const toInsert: any[] = [];
    let skippedCount = 0;

    for (const row of legacyRows || []) {
      if (row.is_excluded) {
        skippedCount++;
        continue;
      }
      const fp = fingerprint(
        row.lecturer_local_user,
        row.session_date,
        row.class_name,
        row.overtime_hours,
        row.note
      );
      if (seen.has(fp)) {
        skippedCount++;
        continue;
      }
      seen.add(fp);
      toInsert.push({
        lecturer_local_user: row.lecturer_local_user.toLowerCase().trim().split('@')[0],
        session_date: toISODate(row.session_date),
        class_name: String(row.class_name || '').trim(),
        slots: Array.isArray(row.slots) && row.slots.length > 0 ? row.slots : ['COD'],
        overtime_hours: Math.max(0, Number(row.overtime_hours) || 0),
        note: (row.note || '').trim() || null,
        created_by: currentUser.id,
        created_by_email: currentUser.email || null,
        is_deleted: false,
      });
    }

    if (toInsert.length > 0) {
      const { error: insErr } = await supabase
        .from('teaching_manual_sessions')
        .insert(toInsert);
      if (insErr) {
        return { success: false, migratedCount: 0, skippedCount, error: insErr.message };
      }
    }

    return {
      success: true,
      migratedCount: toInsert.length,
      skippedCount,
    };
  } catch (err: any) {
    return {
      success: false,
      migratedCount: 0,
      skippedCount: 0,
      error: err?.message || 'Lỗi khi migrate ca thủ công từ báo cáo cũ',
    };
  }
}

export async function fetchReports(): Promise<TeachingReportRecord[]> {
  const reportsMap = new Map<string, TeachingReportRecord>();

  try {
    const { data, error } = await supabase
      .from('teaching_reports')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && data) {
      for (const row of data) {
        reportsMap.set(String(row.id), {
          id: String(row.id),
          name: row.name || 'Báo cáo không tên',
          from_date: row.from_date,
          to_date: row.to_date,
          semester: row.semester || undefined,
          year: row.year || undefined,
          half: row.half || undefined,
          filters: row.filters || {},
          signatures: row.signatures || {},
          created_by: row.created_by,
          created_by_email: row.created_by_email || null,
          created_at: row.created_at,
          updated_at: row.updated_at,
          status: row.status || 'draft',
          total_hours: row.total_hours || 0,
          official_hours: row.total_official || 0,
          overtime_hours: row.total_overtime || 0,
          is_stale: Boolean(row.is_stale),
          stale_reason: row.stale_reason || null,
        });
      }
    }
  } catch (err) {
    console.warn('Could not fetch reports from Supabase:', err);
  }

  try {
    const localSaved = localStorage.getItem(LOCAL_STORAGE_REPORTS_KEY);
    if (localSaved) {
      const localReports: TeachingReportRecord[] = JSON.parse(localSaved);
      for (const rep of localReports) {
        if (!reportsMap.has(rep.id)) {
          reportsMap.set(rep.id, { ...rep, is_local_only: true });
        }
      }
    }
  } catch (e) {
    console.warn('Error reading local reports:', e);
  }

  return Array.from(reportsMap.values()).sort((a, b) => {
    const tA = a.created_at ? new Date(a.created_at).getTime() : 0;
    const tB = b.created_at ? new Date(b.created_at).getTime() : 0;
    return tB - tA;
  });
}

export async function saveTeachingReport(
  reportData: Omit<TeachingReportRecord, 'id' | 'created_at' | 'updated_at'>,
  sessions: TeachingSession[],
  existingReportId?: string
): Promise<{ success: boolean; reportId: string; isCloud: boolean; error?: string }> {
  const now = new Date().toISOString();

  const visibleSessions = sessions.filter((s) => !s.isExcluded);
  const totalOfficial = visibleSessions.reduce((sum, s) => sum + s.officialHours, 0);
  const totalOvertime = visibleSessions.reduce((sum, s) => sum + s.overtimeHours, 0);
  const totalHours = totalOfficial + totalOvertime;

  const uniqueOfficialOvertimeByKey = new Map<string, number>();
  const uniqueManualOvertimeById = new Map<string, number>();

  for (const s of visibleSessions) {
    const cleanUser = s.lecturerUser.toLowerCase().trim().split('@')[0];
    const sessionDateIso =
      s.parsedDate instanceof Date && !isNaN(s.parsedDate.getTime())
        ? formatLocalDateToISO(s.parsedDate)
        : toISODate(s.dateFormatted);
    const ot = Number(s.overtimeHours) || 0;

    if (s.isManual) {
      if (uniqueManualOvertimeById.has(s.id)) {
        const existingVal = uniqueManualOvertimeById.get(s.id)!;
        if (existingVal !== ot) {
          return {
            success: false,
            reportId: '',
            isCloud: false,
            error: `Phát hiện xung đột COD trùng lặp cho ca thủ công (${s.lecturerUser}, ${sessionDateIso}, ${s.className}). Vui lòng kiểm tra lại.`,
          };
        }
      } else {
        uniqueManualOvertimeById.set(s.id, ot);
      }
      continue;
    }

    const key = `${cleanUser}_${sessionDateIso}_${s.className.trim()}`;
    if (uniqueOfficialOvertimeByKey.has(key)) {
      const existingVal = uniqueOfficialOvertimeByKey.get(key)!;
      if (existingVal !== ot) {
        return {
          success: false,
          reportId: '',
          isCloud: false,
          error: `Phát hiện xung đột COD trùng lặp cho ca (${s.lecturerUser}, ${sessionDateIso}, ${s.className}): ${existingVal}h vs ${ot}h. Vui lòng kiểm tra lại.`,
        };
      }
    } else {
      uniqueOfficialOvertimeByKey.set(key, ot);
    }
  }

  const sumUniqueOfficialOvertime = Array.from(uniqueOfficialOvertimeByKey.values()).reduce(
    (sum, val) => sum + val,
    0
  );
  const sumUniqueManualOvertime = Array.from(uniqueManualOvertimeById.values()).reduce(
    (sum, val) => sum + val,
    0
  );

  if (Math.abs(totalOvertime - (sumUniqueOfficialOvertime + sumUniqueManualOvertime)) > 0.001) {
    return {
      success: false,
      reportId: '',
      isCloud: false,
      error: `Tổng COD trong các ca (${totalOvertime}h) không khớp với tổng COD hợp lệ (${sumUniqueOfficialOvertime + sumUniqueManualOvertime}h). Hủy lưu để tránh cộng dồn sai lệch.`,
    };
  }

  const { data: authData } = await supabase.auth.getSession();
  const currentUser = authData?.session?.user;

  const resolvedYear: number =
    Number(reportData.year) ||
    Number(reportData.filters?.year) ||
    (reportData.from_date ? new Date(reportData.from_date).getFullYear() : new Date().getFullYear()) ||
    2026;

  let resolvedSemester: string =
    (reportData.semester || reportData.filters?.semester || '').trim();

  let resolvedHalf: string =
    (reportData.half || reportData.filters?.half || '').trim();

  if (!resolvedSemester) {
    const dateObj = reportData.from_date ? new Date(reportData.from_date) : new Date();
    const month = !isNaN(dateObj.getTime()) ? dateObj.getMonth() + 1 : 10;
    if (month >= 1 && month <= 4) {
      resolvedSemester = 'Spring';
    } else if (month >= 5 && month <= 8) {
      resolvedSemester = 'Summer';
    } else {
      resolvedSemester = 'Fall';
    }
  }

  if (!resolvedHalf) {
    resolvedHalf = 'Không chia Half';
  }

  const reportRow: any = {
    name: reportData.name,
    from_date: toISODate(reportData.from_date),
    to_date: toISODate(reportData.to_date),
    semester: resolvedSemester,
    year: resolvedYear,
    half: resolvedHalf,
    filters: reportData.filters,
    signatures: reportData.signatures,
    status: reportData.status || 'draft',
    total_official: totalOfficial,
    total_overtime: totalOvertime,
    total_hours: totalHours,
    created_by: currentUser?.id || null,
    created_by_email: currentUser?.email || null,
    is_stale: false,
    stale_reason: null,
  };

  let savedId = existingReportId || '';

  try {
    let trRes;
    if (existingReportId && !existingReportId.startsWith('rep_')) {
      trRes = await supabase
        .from('teaching_reports')
        .update({ ...reportRow, updated_at: now })
        .eq('id', existingReportId)
        .select()
        .single();
    } else {
      trRes = await supabase
        .from('teaching_reports')
        .insert([reportRow])
        .select()
        .single();
    }

    if (trRes.error) {
      console.error('Supabase teaching_reports error:', trRes.error);
      return {
        success: false,
        reportId: '',
        isCloud: false,
        error: `Lỗi bảng teaching_reports: ${trRes.error.message}`,
      };
    }

    if (!trRes.data) {
      return {
        success: false,
        reportId: '',
        isCloud: false,
        error: 'Không nhận được dữ liệu xác nhận từ Supabase',
      };
    }

    savedId = String(trRes.data.id);

    if (existingReportId && !existingReportId.startsWith('rep_')) {
      const { error: delErr } = await supabase
        .from('teaching_report_sessions')
        .delete()
        .eq('report_id', savedId);
      if (delErr) {
        console.warn('Lỗi khi xóa session cũ:', delErr.message);
      }
    }

    const sessionRows = sessions.map((s) => {
      const sessionDateIso =
        s.parsedDate instanceof Date && !isNaN(s.parsedDate.getTime())
          ? formatLocalDateToISO(s.parsedDate)
          : toISODate(s.dateFormatted);

      return {
        report_id: savedId,
        lecturer_local_user: s.lecturerUser,
        session_date: sessionDateIso,
        class_name: s.className,
        slots: s.slots,
        official_hours: s.officialHours,
        overtime_hours: s.overtimeHours,
        note: s.note || '',
        is_manual: s.isManual || false,
        is_excluded: Boolean(s.isExcluded),
      };
    });

    if (sessionRows.length > 0) {
      for (let i = 0; i < sessionRows.length; i += 100) {
        const chunk = sessionRows.slice(i, i + 100);
        const { error: sessErr } = await supabase
          .from('teaching_report_sessions')
          .insert(chunk);
        if (sessErr) {
          console.error('Supabase teaching_report_sessions error:', sessErr);
          return {
            success: false,
            reportId: savedId,
            isCloud: false,
            error: `Lỗi bảng teaching_report_sessions: ${sessErr.message}`,
          };
        }
      }
    }

    const adjustmentsToUpsert: TeachingAdjustment[] = [];
    for (const s of sessions) {
      if (s.isManual) continue;
      const cleanUser = s.lecturerUser.toLowerCase().trim().split('@')[0];
      const sessionDateIso =
        s.parsedDate instanceof Date && !isNaN(s.parsedDate.getTime())
          ? formatLocalDateToISO(s.parsedDate)
          : toISODate(s.dateFormatted);
      const className = s.className.trim();
      const ot = Number(s.overtimeHours) || 0;
      const note = (s.note || '').trim();

      if (ot > 0 || note !== '') {
        adjustmentsToUpsert.push({
          lecturer_local_user: cleanUser,
          session_date: sessionDateIso,
          class_name: className,
          overtime_hours: ot,
          note: note || null,
          updated_by: currentUser?.id || null,
          updated_at: now,
        });
      }
    }

    if (adjustmentsToUpsert.length > 0) {
      try {
        const { error: adjErr } = await supabase
          .from('teaching_adjustments')
          .upsert(adjustmentsToUpsert, {
            onConflict: 'lecturer_local_user,session_date,class_name',
          });

        if (adjErr) {
          console.warn('Could not upsert teaching_adjustments:', adjErr.message);
        } else {
          try {
            const existing: TeachingAdjustment[] = JSON.parse(
              localStorage.getItem(LOCAL_STORAGE_ADJUSTMENTS_KEY) || '[]'
            );
            const map = new Map<string, TeachingAdjustment>();
            for (const item of existing) {
              const k = makeAdjustmentKey(item.lecturer_local_user, item.session_date, item.class_name);
              map.set(k, item);
            }
            for (const item of adjustmentsToUpsert) {
              const k = makeAdjustmentKey(item.lecturer_local_user, item.session_date, item.class_name);
              map.set(k, item);
            }
            localStorage.setItem(
              LOCAL_STORAGE_ADJUSTMENTS_KEY,
              JSON.stringify(Array.from(map.values()))
            );
          } catch {}
        }
      } catch (adjEx) {
        console.warn('Error in global adjustments upsert:', adjEx);
      }
    }
  } catch (err: any) {
    console.error('Supabase network or query error:', err);
    return {
      success: false,
      reportId: '',
      isCloud: false,
      error: `Lỗi hệ thống: ${err?.message || 'Không xác định'}`,
    };
  }

  try {
    const localRep: TeachingReportRecord = {
      id: savedId,
      name: reportData.name,
      from_date: toISODate(reportData.from_date),
      to_date: toISODate(reportData.to_date),
      semester: reportData.semester || undefined,
      year: reportData.year || undefined,
      half: reportData.half || undefined,
      filters: reportData.filters,
      signatures: reportData.signatures,
      created_by: reportRow.created_by || null,
      created_at: now,
      updated_at: now,
      status: reportData.status || 'draft',
      total_hours: totalHours,
      official_hours: totalOfficial,
      overtime_hours: totalOvertime,
      sessions_count: sessions.length,
      is_local_only: false,
    };

    const saved = JSON.parse(localStorage.getItem(LOCAL_STORAGE_REPORTS_KEY) || '[]');
    const filtered = saved.filter((r: any) => r.id !== savedId);
    filtered.unshift(localRep);
    localStorage.setItem(LOCAL_STORAGE_REPORTS_KEY, JSON.stringify(filtered));

    localStorage.setItem(
      `${LOCAL_STORAGE_REPORT_SESSIONS_PREFIX}${savedId}`,
      JSON.stringify(sessions)
    );
  } catch (e) {
    console.warn('Error syncing to local cache:', e);
  }

  return {
    success: true,
    reportId: savedId,
    isCloud: true,
  };
}

export async function loadReportDetails(reportId: string): Promise<{
  report: TeachingReportRecord;
  sessions: TeachingSession[];
  overtimeStore: Record<string, number>;
  noteStore: Record<string, string>;
  manualSessions: TeachingSession[];
  excludedStore: Record<string, boolean>;
} | null> {
  let report: TeachingReportRecord | null = null;
  let sessions: TeachingSession[] = [];
  const overtimeStore: Record<string, number> = {};
  const noteStore: Record<string, string> = {};
  const manualSessions: TeachingSession[] = [];
  const excludedStore: Record<string, boolean> = {};

  try {
    const { data: repData } = await supabase
      .from('teaching_reports')
      .select('*')
      .eq('id', reportId)
      .single();

    if (repData) {
      report = {
        id: String(repData.id),
        name: repData.name,
        from_date: repData.from_date,
        to_date: repData.to_date,
        semester: repData.semester,
        year: repData.year,
        half: repData.half,
        filters: repData.filters || {},
        signatures: repData.signatures || {},
        created_by: repData.created_by,
        created_by_email: repData.created_by_email || null,
        created_at: repData.created_at,
        updated_at: repData.updated_at,
        status: repData.status || 'draft',
        total_hours: repData.total_hours || 0,
        official_hours: repData.total_official || 0,
        overtime_hours: repData.total_overtime || 0,
        is_stale: Boolean(repData.is_stale),
        stale_reason: repData.stale_reason || null,
      };

      const { data: sessData } = await supabase
        .from('teaching_report_sessions')
        .select('*')
        .eq('report_id', reportId);

      if (sessData && sessData.length > 0) {
        for (let rowIdx = 0; rowIdx < sessData.length; rowIdx++) {
          const row = sessData[rowIdx];
          const { date, formatted } = parseScheduleDate(row.session_date);
          const isManual = Boolean(row.is_manual);
          const isoDate = toISODate(row.session_date);
          const sessionKey = isManual
            ? row.id
              ? `manual_rep_${row.id}`
              : `manual_rep_${row.lecturer_local_user}_${isoDate}_${row.class_name}_${rowIdx}`
            : `${row.lecturer_local_user}_${isoDate}_${row.class_name}`;
          const altKey = isManual
            ? sessionKey
            : `${row.lecturer_local_user}_${formatted || row.session_date}_${row.class_name}`;

          if (row.overtime_hours > 0) {
            overtimeStore[sessionKey] = row.overtime_hours;
            if (altKey !== sessionKey) overtimeStore[altKey] = row.overtime_hours;
          }
          if (row.note) {
            noteStore[sessionKey] = row.note;
            if (altKey !== sessionKey) noteStore[altKey] = row.note;
          }

          const isExcluded = Boolean(row.is_excluded);
          if (isExcluded) {
            excludedStore[sessionKey] = true;
            if (altKey !== sessionKey) excludedStore[altKey] = true;
          }

          const sessObj: TeachingSession = {
            id: sessionKey,
            lecturerUser: row.lecturer_local_user,
            dateFormatted: formatted || row.session_date,
            parsedDate: date || new Date(0),
            className: row.class_name,
            slots: row.slots || ['S1'],
            officialHours: row.official_hours || 0,
            overtimeHours: row.overtime_hours || 0,
            note: row.note || '',
            isManual,
            isExcluded,
          };

          sessions.push(sessObj);
          if (isManual) {
            manualSessions.push(sessObj);
          }
        }
      }
    }
  } catch (err) {
    console.warn('Error reading report from Supabase:', err);
  }

  if (!report) {
    try {
      const saved = JSON.parse(localStorage.getItem(LOCAL_STORAGE_REPORTS_KEY) || '[]');
      const found = saved.find((r: any) => r.id === reportId);
      if (found) {
        report = found;
        const savedSessions = JSON.parse(
          localStorage.getItem(`${LOCAL_STORAGE_REPORT_SESSIONS_PREFIX}${reportId}`) || '[]'
        );
        sessions = savedSessions;
        for (const s of sessions) {
          if (s.overtimeHours > 0) overtimeStore[s.id] = s.overtimeHours;
          if (s.note) noteStore[s.id] = s.note;
          if (s.isManual) manualSessions.push(s);
          if (s.isExcluded) excludedStore[s.id] = true;
        }
      }
    } catch (e) {
      console.warn('Error reading local report details:', e);
    }
  }

  if (!report) return null;

  return {
    report,
    sessions,
    overtimeStore,
    noteStore,
    manualSessions,
    excludedStore,
  };
}

export async function deleteTeachingReport(reportId: string): Promise<boolean> {
  let success = false;

  try {
    await supabase.from('teaching_report_sessions').delete().eq('report_id', reportId);
    const { error } = await supabase.from('teaching_reports').delete().eq('id', reportId);
    if (!error) success = true;
  } catch (e) {
    console.warn('Could not delete from Supabase:', e);
  }

  try {
    const saved = JSON.parse(localStorage.getItem(LOCAL_STORAGE_REPORTS_KEY) || '[]');
    const updated = saved.filter((r: any) => r.id !== reportId);
    localStorage.setItem(LOCAL_STORAGE_REPORTS_KEY, JSON.stringify(updated));
    localStorage.removeItem(`${LOCAL_STORAGE_REPORT_SESSIONS_PREFIX}${reportId}`);
    success = true;
  } catch {}

  return success;
}

export async function updateReportStatus(
  reportId: string,
  status: 'draft' | 'final'
): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase
      .from('teaching_reports')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', reportId);

    if (error) {
      console.error('Supabase update status error:', error);
      return { success: false, error: error.message };
    }
  } catch (e: any) {
    console.error('Could not update status on Supabase:', e);
    return { success: false, error: e?.message || 'Lỗi mạng khi cập nhật trạng thái' };
  }

  try {
    const saved = JSON.parse(localStorage.getItem(LOCAL_STORAGE_REPORTS_KEY) || '[]');
    const updated = saved.map((r: any) => (r.id === reportId ? { ...r, status } : r));
    localStorage.setItem(LOCAL_STORAGE_REPORTS_KEY, JSON.stringify(updated));
  } catch {}

  return { success: true };
}
