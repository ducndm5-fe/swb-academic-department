import * as cheerio from 'cheerio';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const SWIN360_ORIGIN = 'https://swin360.swin.edu.vn';
export const SEASON_ORDER = ['Spring', 'Summer', 'Fall'] as const;
export type SeasonName = (typeof SEASON_ORDER)[number];

const SEASON_TO_MMM: Record<SeasonName, string> = {
  Spring: 'Jan',
  Summer: 'May',
  Fall: 'Sep',
};
const SEASON_TO_MONTH: Record<SeasonName, number> = {
  Spring: 1,
  Summer: 5,
  Fall: 9,
};
const DEFAULT_HALF = 'Không chia Half';
const PLACEHOLDER_DATES = new Set(['', '00/00/0000', '0000-00-00', '-', '--', 'none', 'nat', 'nan']);
const MAX_TERMS_PER_RUN = 12;
const BATCH_SIZE = 300;
const REQUEST_TIMEOUT_MS = 20000;

export interface SyncModules {
  offerings: boolean;
  roster: boolean;
  schedule: boolean;
  attendance: boolean;
  preterm: boolean;
  lecturers: boolean;
  students: boolean;
  transcripts: boolean;
}

export interface SyncRunOptions {
  cookieHeader: string;
  fromSeason: SeasonName;
  fromYear: number;
  toSeason: SeasonName;
  toYear: number;
  modules: SyncModules;
  dryRun: boolean;
  supabaseUrl: string;
  supabaseKey: string;
  userJwt?: string;
  usingServiceRole: boolean;
  signal: AbortSignal;
}

export type SyncStreamEvent =
  | {
      type: 'init';
      terms: string[];
      dryRun: boolean;
      usingServiceRole: boolean;
    }
  | {
      type: 'phase';
      phaseId: string;
      label: string;
      status: 'running' | 'done' | 'skipped' | 'error';
      detail?: string;
      current?: number;
      total?: number;
    }
  | {
      type: 'progress';
      phaseId: string;
      current: number;
      total: number;
      item: string;
      detail?: string;
      level?: 'info' | 'warn' | 'error' | 'ok';
    }
  | {
      type: 'table';
      table: string;
      layer: 'ops' | 'core';
      term?: string;
      scraped: number;
      written: number;
      status: 'ok' | 'dry_run' | 'skipped' | 'error';
      message?: string;
    }
  | {
      type: 'log';
      level: 'info' | 'ok' | 'warn' | 'error';
      message: string;
    }
  | {
      type: 'done';
      aborted: boolean;
      dryRun: boolean;
      durationMs: number;
      badDatesCount: number;
      badDatesSample: string[];
      totals: {
        tablesOk: number;
        tablesSkipped: number;
        tablesError: number;
        totalScraped: number;
        totalWritten: number;
      };
    };

export interface SwinTermOption {
  termId: string;
  label: string;
  season?: SeasonName;
  year?: number;
}

function cleanText(value: unknown): string {
  if (value === null || value === undefined) return '';
  let s = String(value);
  s = s.replace(/[\x00-\x1F\x7F]/g, '');
  s = s.replace(/\s+/g, ' ').trim();
  const low = s.toLowerCase();
  if (low === 'nan' || low === 'none' || low === 'nat') return '';
  return s;
}

function nullIfEmpty(value: unknown): string | null {
  const s = cleanText(value);
  return s !== '' ? s : null;
}

function parseFloatVal(value: unknown): number | null {
  const s = cleanText(value).replace(',', '.');
  if (!s || s === '--' || s === '-' || s.toLowerCase() === 'n/a') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function parseIntVal(value: unknown, defaultVal: number | null = null): number | null {
  const n = parseFloatVal(value);
  if (n === null) return defaultVal;
  return Math.trunc(n);
}

function parseDateIso(value: unknown, badDates: string[]): string | null {
  const s = cleanText(value);
  if (PLACEHOLDER_DATES.has(s.toLowerCase())) return null;

  // Already YYYY-MM-DD
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY (day-first matching Swin360 & Python v2)
  const dmMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (dmMatch) {
    const d = Number(dmMatch[1]);
    const m = Number(dmMatch[2]);
    let y = Number(dmMatch[3]);
    if (y < 100) y += y >= 70 ? 1900 : 2000;
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  const parsed = Date.parse(s);
  if (Number.isFinite(parsed)) {
    const dt = new Date(parsed);
    return dt.toISOString().slice(0, 10);
  }

  badDates.push(s);
  return null;
}

function parseAttendanceDate(dateCol: string, year: number): string | null {
  const cleaned = cleanText(dateCol).replace(/(_\d+)$/, '');
  const parts = cleaned.split(/[/-]/);
  if (parts.length >= 2 && /^\d+$/.test(parts[0]) && /^\d+$/.test(parts[1])) {
    const day = Number(parts[0]);
    const month = Number(parts[1]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return null;
}

function makeTermCode(season: SeasonName, year: number): string {
  return `${SEASON_TO_MMM[season]}-${String(year).slice(-2)}`;
}

function makeSortOrder(season: SeasonName, year: number): number {
  return year * 100 + SEASON_TO_MONTH[season];
}

function parseTranscriptTermCode(raw: unknown): string | null {
  const s = cleanText(raw).toLowerCase();
  if (!s) return null;

  const m1 = s.match(/^(jan|feb|may|sep|oct|spring|summer|fall|autumn)[\s\-_]*(\d{2}|\d{4})$/);
  if (m1) {
    const yy = m1[2].slice(-2);
    if (['jan', 'feb', 'spring'].includes(m1[1])) return `Jan-${yy}`;
    if (['may', 'summer'].includes(m1[1])) return `May-${yy}`;
    if (['sep', 'oct', 'fall', 'autumn'].includes(m1[1])) return `Sep-${yy}`;
  }

  const m2 = s.match(/^(\d{4})[\s\-_]*(spring|summer|fall|autumn|jan|may|sep)$/);
  if (m2) {
    const yy = m2[1].slice(-2);
    if (['jan', 'spring'].includes(m2[2])) return `Jan-${yy}`;
    if (['may', 'summer'].includes(m2[2])) return `May-${yy}`;
    if (['sep', 'fall', 'autumn'].includes(m2[2])) return `Sep-${yy}`;
  }

  return null;
}

function normalizeHandle(raw: unknown): string | null {
  let s = cleanText(raw).toLowerCase();
  if (!s || ['-', 'na', 'n/a', 'tba', 'tbd', 'none', 'null'].includes(s)) return null;
  const atIdx = s.indexOf('@');
  if (atIdx >= 0) s = s.slice(0, atIdx);
  s = s.replace(/\s*[:=(]\s*\d+.*$/, '');
  s = s.replace(/\s+-\s*\d+\s*$/, '');
  s = s.replace(/[^a-z0-9._-]/g, '');
  return s || null;
}

function parseLecturersWithHours(rawStr: string): Array<[string, number | null]> {
  const seen = new Map<string, number | null>();
  for (const token of cleanText(rawStr).split(/[,;/|\n]+/)) {
    const handle = normalizeHandle(token);
    if (!handle) continue;
    const m = token.match(/[:=(]\s*(\d+(?:[.,]\d+)?)/);
    const hours = m ? Number(m[1].replace(',', '.')) : null;
    if (!seen.has(handle) || (hours !== null && seen.get(handle) === null)) {
      seen.set(handle, Number.isFinite(hours as number) ? hours : null);
    }
  }
  return Array.from(seen.entries());
}

function inferMajor(subjectCode: string | null): string | null {
  const code = cleanText(subjectCode).toUpperCase();
  if (!code) return null;
  if (/^(COS|SWE|ICT|INF|TNE)/.test(code)) return 'CS';
  if (/^(BUS|ACC|FIN|ECO|MGT|MKT|SCM|HRM)/.test(code)) return 'BUS';
  if (/^(MDA|PUB|JOU|ADV|COM|PRN)/.test(code)) return 'MCMN';
  if (/^(DCO|DES|DDD|PHO)/.test(code)) return 'DES';
  if (code.startsWith('VOV')) return 'VOV';
  if (/^(ENG|GCED|GEN|SKL|EAP|FND)/.test(code)) return 'GCED';
  return null;
}

function decodeCfEmail(cfemail: string): string {
  try {
    if (cfemail.length < 4) return '';
    const key = parseInt(cfemail.slice(0, 2), 16);
    if (!Number.isFinite(key)) return '';
    let out = '';
    for (let i = 2; i < cfemail.length; i += 2) {
      out += String.fromCharCode(parseInt(cfemail.slice(i, i + 2), 16) ^ key);
    }
    return out;
  } catch {
    return '';
  }
}

function extractEmail($: cheerio.CheerioAPI, tdEl: any): string {
  if (!tdEl || tdEl.length === 0) return '';
  const cfAnchor = tdEl.find('a.__cf_email__, a[data-cfemail]').first();
  if (cfAnchor.length > 0) {
    const encoded = cfAnchor.attr('data-cfemail') || '';
    const decoded = decodeCfEmail(encoded);
    if (decoded.includes('@')) return cleanText(decoded);
  }
  const text = cleanText(tdEl.text());
  const low = text.toLowerCase();
  if (low === '[email protected]' || low === '[email\xa0protected]') return '';
  return text;
}

function cleanAttColumn(col: string): string {
  const c = cleanText(col);
  const match = c.match(/(\d{1,2}\/\d{1,2}(?:_\d+)?)/);
  if (match) return match[1];
  const low = c.toLowerCase();
  if (low.includes('stt')) return 'stt';
  if (low.includes('tên đăng nhập')) return 'user';
  if (low.includes('mã')) return 'std_id_vn';
  if (low.includes('tổng vắng')) return 'total_absent';
  if (low.includes('% vắng')) return 'percent_absent';
  if (low.includes('tổng')) return 'total';
  return c;
}

export function buildTermsRange(
  s1: SeasonName,
  y1: number,
  s2: SeasonName,
  y2: number
): Array<{ season: SeasonName; year: number; label: string; termCode: string }> {
  const a = y1 * 3 + SEASON_ORDER.indexOf(s1);
  const b = y2 * 3 + SEASON_ORDER.indexOf(s2);
  if (b < a || b - a + 1 > MAX_TERMS_PER_RUN) return [];
  const out: Array<{ season: SeasonName; year: number; label: string; termCode: string }> = [];
  for (let k = a; k <= b; k++) {
    const year = Math.floor(k / 3);
    const si = k % 3;
    const season = SEASON_ORDER[si];
    out.push({
      season,
      year,
      label: `${season}${year}`,
      termCode: makeTermCode(season, year),
    });
  }
  return out;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });
}

async function fetchHtml(
  pathname: string,
  cookieHeader: string,
  params?: Record<string, string>,
  signal?: AbortSignal,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<string> {
  const url = new URL(pathname, SWIN360_ORIGIN);
  if (url.origin !== SWIN360_ORIGIN) {
    throw new Error('Disallowed upstream host');
  }
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, v);
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });

  try {
    const res = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9,vi;q=0.8',
        Referer: `${SWIN360_ORIGIN}/`,
        Cookie: cookieHeader,
        Accept: 'text/html,application/xhtml+xml,*/*',
      },
    });

    if (res.status === 301 || res.status === 302 || res.status === 401 || res.status === 403) {
      throw new Error('COOKIE_EXPIRED');
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

export async function testSwin360Cookie(cookieHeader: string): Promise<{
  ok: boolean;
  terms: SwinTermOption[];
  error?: string;
}> {
  try {
    const html = await fetchHtml('/group/group_showlist.php', cookieHeader, undefined, undefined, 15000);
    const $ = cheerio.load(html);
    const terms: SwinTermOption[] = [];
    $('select[name="term_id"] option').each((_, el) => {
      const val = cleanText($(el).attr('value'));
      const label = cleanText($(el).text());
      if (!val || val === 'all' || !label) return;
      const m = label.match(/^(Spring|Summer|Fall)\s*(\d{4})$/i);
      const season = m
        ? ((m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase()) as SeasonName)
        : undefined;
      const year = m ? Number(m[2]) : undefined;
      terms.push({ termId: val, label, season, year });
    });

    if (terms.length === 0) {
      return {
        ok: false,
        terms: [],
        error: 'Không lấy được danh sách kỳ học từ Swin360. Kiểm tra lại PHPSESSID còn hiệu lực không.',
      };
    }
    return { ok: true, terms };
  } catch (err) {
    if (err instanceof Error && err.message === 'COOKIE_EXPIRED') {
      return {
        ok: false,
        terms: [],
        error: 'PHPSESSID đã hết hạn hoặc bị Swin360 từ chối truy cập.',
      };
    }
    return {
      ok: false,
      terms: [],
      error: err instanceof Error ? err.message : 'Không kết nối được tới Swin360.',
    };
  }
}

function parsePlanPage($: cheerio.CheerioAPI, badDates: string[]) {
  const slots: string[] = [];
  const lec2: string[] = [];

  $('tr').each((_, tr) => {
    const tds = $(tr).find('td');
    if (tds.length === 0) return;
    const label = cleanText($(tds[0]).text()).toLowerCase();
    if (label === 'ngày tháng') {
      tds.slice(1).each((__, td) => {
        const m = $(td).text().match(/\((S\d+)\)/);
        slots.push(m ? m[1] : '');
      });
    } else if (label === 'giảng viên 2') {
      tds.slice(1).each((__, td) => {
        const a = $(td).find('a').first();
        lec2.push(a.length ? cleanText(a.text()) : '');
      });
    }
  });

  const form = $('form[name="edit_plan"]').first();
  if (form.length === 0) return [];

  const items: Array<{
    no: string;
    date: string | null;
    desc: string | null;
    room: string | null;
    teacher: string | null;
    slot: string | null;
    lecturer2: string | null;
  }> = [];

  form.find('tr').each((_, tr) => {
    const dateInp = $(tr)
      .find('input')
      .filter((__, el) => /^date_\d+$/.test($(el).attr('name') || ''))
      .first();
    if (dateInp.length === 0) return;

    const nameAttr = dateInp.attr('name') || '';
    const sid = nameAttr.slice('date_'.length);
    const firstTd = $(tr).find('td').first();
    const mNo = cleanText(firstTd.text()).match(/^(\d+)/);
    const no = mNo ? mNo[1] : String(items.length + 1);

    const val = (prefix: string) => {
      const inp = $(tr).find(`input[name="${prefix}_${sid}"]`).first();
      return inp.length ? cleanText(inp.attr('value')) : '';
    };

    const idx = items.length;
    items.push({
      no,
      date: parseDateIso(val('date'), badDates),
      desc: nullIfEmpty(val('description')),
      room: nullIfEmpty(val('room')),
      teacher: nullIfEmpty(val('teacher')),
      slot: idx < slots.length ? nullIfEmpty(slots[idx]) : null,
      lecturer2: idx < lec2.length ? nullIfEmpty(lec2[idx]) : null,
    });
  });

  return items;
}

function parseAttendanceTable(
  html: string,
  season: SeasonName,
  year: number,
  groupName: string
): Array<Record<string, unknown>> {
  const $ = cheerio.load(html);
  const excludeAtt = new Set([
    'semester',
    'year',
    'half',
    'class',
    'stt',
    'user',
    'std_id_vn',
    'name',
    'total_absent',
    'percent_absent',
    'total',
    'tổng vắng',
    '% vắng',
    'tổng',
  ]);

  // Choose the table with the widest row (handles colspan title rows & 2-row headers)
  let bestTable: cheerio.Cheerio<any> | null = null;
  let bestColCount = 0;

  $('table').each((_, tbl) => {
    let maxColsInTable = 0;
    $(tbl)
      .find('tr')
      .slice(0, 6)
      .each((__, tr) => {
        const cols = $(tr).find('th, td').length;
        if (cols > maxColsInTable) maxColsInTable = cols;
      });
    if (maxColsInTable > bestColCount) {
      bestColCount = maxColsInTable;
      bestTable = $(tbl);
    }
  });

  if (!bestTable || bestColCount < 4) return [];

  const rows = (bestTable as cheerio.Cheerio<any>).find('tr');
  if (rows.length < 2) return [];

  // Find header row(s) containing user/login or date columns (handles 1-row or 2-row headers)
  let headerRowIdx = -1;
  let headers: string[] = [];
  const maxScan = Math.min(rows.length, 5);

  for (let r = 0; r < maxScan; r++) {
    const rowCells = $(rows[r]).find('th, td');
    const candidate: string[] = [];
    const nonSpanningPrefix: string[] = [];
    let hitSpan = false;
    rowCells.each((_, cell) => {
      const label = cleanAttColumn($(cell).text());
      candidate.push(label);
      const colspan = Number($(cell).attr('colspan') || '1');
      if (colspan > 1) {
        hitSpan = true;
      } else if (!hitSpan) {
        nonSpanningPrefix.push(label);
      }
    });
    const hasUser = candidate.some((c) => ['user', 'tên đăng nhập'].includes(c.toLowerCase()));
    const hasDate = candidate.some((c) => /\d{1,2}\/\d{1,2}/.test(c));
    if (hasUser || hasDate) {
      // If multi-row header (user on row r, dates on row r+1), replace colspan cell(s) with row r+1 dates
      if (hasUser && !hasDate && r + 1 < rows.length) {
        const nextRow: string[] = [];
        $(rows[r + 1])
          .find('th, td')
          .each((_, cell) => {
            nextRow.push(cleanAttColumn($(cell).text()));
          });
        if (nextRow.some((c) => /\d{1,2}\/\d{1,2}/.test(c))) {
          headers = [...(hitSpan ? nonSpanningPrefix : candidate), ...nextRow];
          headerRowIdx = r + 1;
          break;
        }
      }
      if (hasUser && hasDate) {
        headers = candidate;
        headerRowIdx = r;
        break;
      }
      if (headerRowIdx === -1 && hasUser) {
        headers = candidate;
        headerRowIdx = r;
      }
    }
  }

  if (headerRowIdx < 0) {
    headerRowIdx = 0;
    $(rows[0])
      .find('th, td')
      .each((_, cell) => {
        headers.push(cleanAttColumn($(cell).text()));
      });
  }

  // Handle duplicate date headers like 12/09, 12/09_2
  const seenHeader = new Map<string, number>();
  const uniqueHeaders = headers.map((h) => {
    const count = seenHeader.get(h) || 0;
    seenHeader.set(h, count + 1);
    return count === 0 ? h : `${h}_${count + 1}`;
  });

  const userIdx = uniqueHeaders.findIndex((c) => ['user', 'tên đăng nhập'].includes(c.toLowerCase()));
  const nameIdx = uniqueHeaders.findIndex((c) =>
    ['name', 'họ tên', 'full_name', 'họ và tên'].includes(c.toLowerCase())
  );
  const codeIdx = uniqueHeaders.findIndex(
    (c) => c.toLowerCase().includes('std_id') || c.toLowerCase() === 'mã'
  );

  const dateCols = uniqueHeaders
    .map((h, idx) => ({ h, idx }))
    .filter(
      ({ h }) =>
        !excludeAtt.has(h.toLowerCase()) && (h.includes('/') || /\d{1,2}[/-]\d{1,2}/.test(h))
    );

  if (userIdx < 0 || dateCols.length === 0) return [];

  const out: Array<Record<string, unknown>> = [];
  rows.slice(headerRowIdx + 1).each((_, tr) => {
    const tds = $(tr).find('td, th');
    if (tds.length < 3) return;
    const uVal = cleanText($(tds[userIdx]).text());
    if (!uVal || ['STT', 'TÊN ĐĂNG NHẬP', 'NO', 'NO.'].includes(uVal.toUpperCase())) return;

    const base = {
      semester: season,
      year,
      half: DEFAULT_HALF,
      class: groupName,
      user: uVal.toLowerCase(),
      std_id_vn: codeIdx >= 0 && codeIdx < tds.length ? nullIfEmpty(cleanText($(tds[codeIdx]).text()).toUpperCase()) : null,
      name: nameIdx >= 0 && nameIdx < tds.length ? nullIfEmpty($(tds[nameIdx]).text()) : null,
    };

    for (const { h, idx } of dateCols) {
      if (idx >= tds.length) continue;
      const statusVal = cleanText($(tds[idx]).text());
      if (!statusVal) continue;
      const iso = parseAttendanceDate(h, year);
      if (iso) {
        out.push({
          ...base,
          attendance_date: iso,
          status: statusVal,
          note: null,
        });
      }
    }
  });

  return out;
}

function createSupabaseWriter(options: SyncRunOptions): SupabaseClient {
  if (options.usingServiceRole) {
    return createClient(options.supabaseUrl, options.supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return createClient(options.supabaseUrl, options.supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: options.userJwt ? { Authorization: `Bearer ${options.userJwt}` } : {},
    },
  });
}

async function writeSyncLog(
  supabase: SupabaseClient,
  tableName: string,
  rowsAffected: number,
  status: string,
  message: string,
  season?: SeasonName,
  year?: number
): Promise<void> {
  try {
    await supabase.from('sync_log').insert({
      semester: season ?? null,
      year: year ?? null,
      half: season ? DEFAULT_HALF : null,
      table_name: tableName,
      rows_affected: rowsAffected,
      status,
      message: message.slice(0, 400),
    });
  } catch {
    // Do not interrupt sync if sync_log write is denied by RLS
  }
}

async function insertBatches(
  supabase: SupabaseClient,
  table: string,
  records: Array<Record<string, unknown>>,
  signal: AbortSignal
): Promise<number> {
  let total = 0;
  for (let i = 0; i < records.length; i += BATCH_SIZE) {
    if (signal.aborted) throw new Error('ABORTED');
    const batch = records.slice(i, i + BATCH_SIZE);
    let lastErr: unknown;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const { error } = await supabase.from(table).insert(batch);
      if (!error) {
        total += batch.length;
        lastErr = null;
        break;
      }
      lastErr = error;
      if (attempt < 3) await sleep(600 * attempt, signal);
    }
    if (lastErr) {
      throw new Error(
        typeof lastErr === 'object' && lastErr && 'message' in lastErr
          ? String((lastErr as { message: unknown }).message)
          : String(lastErr)
      );
    }
  }
  return total;
}

async function upsertBatches(
  supabase: SupabaseClient,
  table: string,
  records: Array<Record<string, unknown>>,
  onConflict: string,
  signal: AbortSignal
): Promise<number> {
  if (records.length === 0) return 0;
  let total = 0;
  for (let i = 0; i < records.length; i += BATCH_SIZE) {
    if (signal.aborted) throw new Error('ABORTED');
    const batch = records.slice(i, i + BATCH_SIZE);
    let lastErr: unknown;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const { error } = await supabase.from(table).upsert(batch, { onConflict });
      if (!error) {
        total += batch.length;
        lastErr = null;
        break;
      }
      lastErr = error;
      if (attempt < 3) await sleep(600 * attempt, signal);
    }
    if (lastErr) {
      throw new Error(
        typeof lastErr === 'object' && lastErr && 'message' in lastErr
          ? String((lastErr as { message: unknown }).message)
          : String(lastErr)
      );
    }
  }
  return total;
}

export async function runSwin360Sync(
  options: SyncRunOptions,
  emit: (event: SyncStreamEvent) => void
): Promise<void> {
  const startedAt = Date.now();
  const badDates: string[] = [];
  let tablesOk = 0;
  let tablesSkipped = 0;
  let tablesError = 0;
  let totalScraped = 0;
  let totalWritten = 0;

  const terms = buildTermsRange(
    options.fromSeason,
    options.fromYear,
    options.toSeason,
    options.toYear
  );
  if (terms.length === 0) {
    emit({
      type: 'log',
      level: 'error',
      message: 'Khoảng kỳ học không hợp lệ (tối đa 12 kỳ mỗi lần chạy).',
    });
    emit({
      type: 'done',
      aborted: false,
      dryRun: options.dryRun,
      durationMs: Date.now() - startedAt,
      badDatesCount: 0,
      badDatesSample: [],
      totals: { tablesOk: 0, tablesSkipped: 0, tablesError: 1, totalScraped: 0, totalWritten: 0 },
    });
    return;
  }

  const latestTerm = terms[terms.length - 1];
  const supabase = createSupabaseWriter(options);

  emit({
    type: 'init',
    terms: terms.map((t) => t.label),
    dryRun: options.dryRun,
    usingServiceRole: options.usingServiceRole,
  });

  if (!options.dryRun && !options.usingServiceRole) {
    emit({
      type: 'log',
      level: 'warn',
      message:
        'Server chưa có SUPABASE_SERVICE_ROLE_KEY — đang dùng phiên đăng nhập hiện tại (RLS có thể chặn ghi). Nên bật Dry-run hoặc cấu hình key phía server.',
    });
  }

  const safeTermReplace = async (
    season: SeasonName,
    year: number,
    termLabel: string,
    table: string,
    records: Array<Record<string, unknown>>
  ) => {
    totalScraped += records.length;
    if (records.length === 0) {
      tablesSkipped += 1;
      emit({
        type: 'table',
        table,
        layer: 'ops',
        term: termLabel,
        scraped: 0,
        written: 0,
        status: 'skipped',
        message: '0 dòng cào được → giữ nguyên dữ liệu hiện có',
      });
      if (!options.dryRun) {
        await writeSyncLog(supabase, table, 0, 'skipped', '0 rows scraped', season, year);
      }
      return;
    }

    if (options.dryRun) {
      tablesOk += 1;
      emit({
        type: 'table',
        table,
        layer: 'ops',
        term: termLabel,
        scraped: records.length,
        written: 0,
        status: 'dry_run',
        message: 'Chạy thử (chưa ghi DB)',
      });
      return;
    }

    try {
      const { error: delErr } = await supabase
        .from(table)
        .delete()
        .eq('semester', season)
        .eq('year', year);
      if (delErr) throw new Error(delErr.message);

      const count = await insertBatches(supabase, table, records, options.signal);
      totalWritten += count;
      tablesOk += 1;
      emit({
        type: 'table',
        table,
        layer: 'ops',
        term: termLabel,
        scraped: records.length,
        written: count,
        status: 'ok',
        message: 'Đã làm mới theo kỳ',
      });
      await writeSyncLog(supabase, table, count, 'success', 'term_refresh', season, year);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'ABORTED') throw err;
      tablesError += 1;
      emit({
        type: 'table',
        table,
        layer: 'ops',
        term: termLabel,
        scraped: records.length,
        written: 0,
        status: 'error',
        message: msg.slice(0, 180),
      });
      await writeSyncLog(supabase, table, 0, 'error', msg, season, year);
    }
  };

  const safeFullReplace = async (
    table: string,
    records: Array<Record<string, unknown>>,
    displayTable?: string
  ) => {
    const shown = displayTable || table;
    totalScraped += records.length;
    if (records.length === 0) {
      tablesSkipped += 1;
      emit({
        type: 'table',
        table: shown,
        layer: 'ops',
        scraped: 0,
        written: 0,
        status: 'skipped',
        message: '0 dòng cào được → giữ nguyên dữ liệu hiện có',
      });
      if (!options.dryRun) {
        await writeSyncLog(supabase, table, 0, 'skipped', '0 rows scraped');
      }
      return;
    }

    if (options.dryRun) {
      tablesOk += 1;
      emit({
        type: 'table',
        table: shown,
        layer: 'ops',
        scraped: records.length,
        written: 0,
        status: 'dry_run',
        message: 'Chạy thử (chưa ghi DB)',
      });
      return;
    }

    try {
      const { error: delErr } = await supabase.from(table).delete().neq('id', 0);
      if (delErr) throw new Error(delErr.message);

      const count = await insertBatches(supabase, table, records, options.signal);
      totalWritten += count;
      tablesOk += 1;
      emit({
        type: 'table',
        table: shown,
        layer: 'ops',
        scraped: records.length,
        written: count,
        status: 'ok',
        message: 'Full refresh hoàn tất',
      });
      await writeSyncLog(supabase, table, count, 'success', 'full_refresh');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'ABORTED') throw err;
      tablesError += 1;
      emit({
        type: 'table',
        table: shown,
        layer: 'ops',
        scraped: records.length,
        written: 0,
        status: 'error',
        message: msg.slice(0, 180),
      });
      await writeSyncLog(supabase, table, 0, 'error', msg);
    }
  };

  const safeCoreUpsert = async (
    table: string,
    records: Array<Record<string, unknown>>,
    onConflict: string
  ) => {
    totalScraped += records.length;
    if (records.length === 0) {
      tablesSkipped += 1;
      emit({
        type: 'table',
        table,
        layer: 'core',
        scraped: 0,
        written: 0,
        status: 'skipped',
        message: 'Không có dòng mới để upsert',
      });
      return;
    }

    if (options.dryRun) {
      tablesOk += 1;
      emit({
        type: 'table',
        table,
        layer: 'core',
        scraped: records.length,
        written: 0,
        status: 'dry_run',
        message: 'Chạy thử (chưa upsert DB)',
      });
      return;
    }

    try {
      const count = await upsertBatches(supabase, table, records, onConflict, options.signal);
      totalWritten += count;
      tablesOk += 1;
      emit({
        type: 'table',
        table,
        layer: 'core',
        scraped: records.length,
        written: count,
        status: 'ok',
        message: `Upsert (${onConflict})`,
      });
      await writeSyncLog(supabase, table, count, 'success', `core_upsert:${onConflict}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'ABORTED') throw err;
      tablesError += 1;
      emit({
        type: 'table',
        table,
        layer: 'core',
        scraped: records.length,
        written: 0,
        status: 'error',
        message: msg.slice(0, 180),
      });
      await writeSyncLog(supabase, table, 0, 'error', msg);
    }
  };

  let aborted = false;

  try {
    // PHASE 0: Connect & read term_id mapping from Swin360
    emit({ type: 'phase', phaseId: 'auth', label: 'Xác thực cookie & đọc kỳ học Swin360', status: 'running' });
    const termCheck = await testSwin360Cookie(options.cookieHeader);
    if (!termCheck.ok) {
      emit({ type: 'phase', phaseId: 'auth', label: 'Xác thực cookie & đọc kỳ học Swin360', status: 'error', detail: termCheck.error });
      emit({ type: 'log', level: 'error', message: termCheck.error || 'Cookie không hợp lệ.' });
      tablesError += 1;
      return;
    }
    const termMapIds = new Map<string, string>();
    for (const t of termCheck.terms) {
      termMapIds.set(t.label, t.termId);
    }
    emit({
      type: 'phase',
      phaseId: 'auth',
      label: 'Xác thực cookie & đọc kỳ học Swin360',
      status: 'done',
      detail: `${termCheck.terms.length} kỳ trên Swin360`,
    });

    // PHASE 1: Per-term scraping (Offerings, Roster, Schedule, Attendance, Preterm)
    const needPerTerm =
      options.modules.offerings ||
      options.modules.roster ||
      options.modules.schedule ||
      options.modules.attendance ||
      options.modules.preterm;

    const scrapedTerms = new Map<
      string,
      {
        season: SeasonName;
        year: number;
        termCode: string;
        course: Array<Record<string, unknown>>;
        students: Array<Record<string, unknown>>;
        schedule: Array<Record<string, unknown>>;
        attendance: Array<Record<string, unknown>>;
        preterm: Array<Record<string, unknown>>;
      }
    >();

    if (needPerTerm) {
      emit({
        type: 'phase',
        phaseId: 'terms',
        label: 'Cào dữ liệu theo kỳ học',
        status: 'running',
        current: 0,
        total: terms.length,
      });

      const needClassDetail =
        options.modules.roster || options.modules.schedule || options.modules.attendance;

      for (let ti = 0; ti < terms.length; ti++) {
        if (options.signal.aborted) throw new Error('ABORTED');
        const t = terms[ti];
        const termId = termMapIds.get(t.label);
        if (!termId) {
          emit({
            type: 'log',
            level: 'warn',
            message: `Bỏ qua ${t.label}: Swin360 không có kỳ này.`,
          });
          continue;
        }

        const out = {
          season: t.season,
          year: t.year,
          termCode: t.termCode,
          course: [] as Array<Record<string, unknown>>,
          students: [] as Array<Record<string, unknown>>,
          schedule: [] as Array<Record<string, unknown>>,
          attendance: [] as Array<Record<string, unknown>>,
          preterm: [] as Array<Record<string, unknown>>,
        };

        emit({
          type: 'log',
          level: 'info',
          message: `Đang tải danh sách lớp ${t.label} (term_id=${termId})...`,
        });

        const htmlList = await fetchHtml(
          '/group/group_showlist.php',
          options.cookieHeader,
          {
            term_id: termId,
            number_class: '1000',
            block_id: '',
            department_id: '',
            course_id: '',
            group_name: '',
            group_status: '',
          },
          options.signal
        );

        const $list = cheerio.load(htmlList);
        const listTable = $list('table#id, table.sortable').first();
        const classEntries: Array<{ gid: string; className: string }> = [];
        const seenClasses = new Set<string>();

        if (listTable.length > 0) {
          const rows = listTable.find('tbody tr').length
            ? listTable.find('tbody tr')
            : listTable.find('tr').slice(1);
          rows.each((_, tr) => {
            const tds = $list(tr).find('td');
            if (tds.length < 12) return;
            const aTag = $list(tds[1]).find('a').first();
            const href = aTag.attr('href') || '';
            const m = href.match(/id=(\d+)/);
            if (!m) return;
            const gid = m[1];
            const className = cleanText(aTag.text());
            if (!className || seenClasses.has(className.toUpperCase())) return;
            seenClasses.add(className.toUpperCase());
            classEntries.push({ gid, className });

            out.course.push({
              semester: t.season,
              year: t.year,
              half: DEFAULT_HALF,
              stt: parseIntVal($list(tds[0]).text()),
              class_name: className,
              subject_code: nullIfEmpty($list(tds[2]).text().toUpperCase()),
              subject_name: nullIfEmpty($list(tds[3]).text()),
              block: nullIfEmpty($list(tds[4]).text()),
              blended: nullIfEmpty($list(tds[5]).text()),
              slot: nullIfEmpty($list(tds[6]).text()),
              lecturers: nullIfEmpty($list(tds[7]).text()),
              number_of_student: parseIntVal($list(tds[8]).text(), 0) ?? 0,
              fail: parseIntVal($list(tds[9]).text(), 0) ?? 0,
              start_day: parseDateIso($list(tds[10]).text(), badDates),
              end_day: parseDateIso($list(tds[11]).text(), badDates),
              action: tds.length > 12 ? nullIfEmpty($list(tds[12]).text()) : null,
            });
          });
        }

        emit({
          type: 'log',
          level: 'ok',
          message: `${t.label}: tìm thấy ${classEntries.length} lớp duy nhất.`,
        });

        // Preterm Fail
        if (options.modules.preterm) {
          try {
            const repHtml = await fetchHtml(
              '/report/report_relearn.php',
              options.cookieHeader,
              undefined,
              options.signal,
              15000
            );
            const $rep = cheerio.load(repHtml);
            const opts: Array<{ val: string; text: string }> = [];
            $rep('select[name="term_id"] option').each((_, el) => {
              const val = cleanText($rep(el).attr('value'));
              const text = cleanText($rep(el).text());
              if (val && val !== 'all') opts.push({ val, text });
            });
            let prevId = '';
            let prevName = '';
            for (let i = 0; i < opts.length; i++) {
              if (opts[i].text === t.label && i > 0) {
                prevId = opts[i - 1].val;
                prevName = opts[i - 1].text;
                break;
              }
            }
            if (prevId) {
              const failHtml = await fetchHtml(
                '/report/report_relearn.php',
                options.cookieHeader,
                { term_id: prevId, btnSubmit: 'View' },
                options.signal,
                20000
              );
              const $f = cheerio.load(failHtml);
              const tFail = $f('table#TBL, table.sortable').first();
              if (tFail.length > 0) {
                const fRows = tFail.find('tbody tr').length
                  ? tFail.find('tbody tr')
                  : tFail.find('tr').slice(1);
                fRows.each((_, tr) => {
                  const tds = $f(tr).find('td');
                  if (tds.length < 12) return;
                  out.preterm.push({
                    semester: t.season,
                    year: t.year,
                    half: DEFAULT_HALF,
                    preterm: prevName,
                    stt: parseIntVal($f(tds[0]).text()),
                    student_name: nullIfEmpty($f(tds[1]).text()),
                    student_code: nullIfEmpty($f(tds[2]).text().toUpperCase()),
                    group_name: nullIfEmpty($f(tds[3]).text()),
                    subject_name: nullIfEmpty($f(tds[4]).text()),
                    subject_code: nullIfEmpty($f(tds[5]).text().toUpperCase()),
                    grade: nullIfEmpty($f(tds[6]).text()),
                    status: nullIfEmpty($f(tds[7]).text()),
                    percent_of_absences: nullIfEmpty($f(tds[8]).text()),
                    start_date: parseDateIso($f(tds[9]).text(), badDates),
                    end_date: parseDateIso($f(tds[10]).text(), badDates),
                    class_status: nullIfEmpty($f(tds[11]).text()),
                  });
                });
              }
            }
            emit({
              type: 'log',
              level: 'info',
              message: `${t.label} PreTerm Fail: ${out.preterm.length} dòng.`,
            });
          } catch (err) {
            if (err instanceof Error && err.message === 'ABORTED') throw err;
            emit({
              type: 'log',
              level: 'warn',
              message: `${t.label} PreTerm lỗi: ${err instanceof Error ? err.message : String(err)}`,
            });
          }
        }

        // Per-class details
        if (needClassDetail && classEntries.length > 0) {
          for (let ci = 0; ci < classEntries.length; ci++) {
            if (options.signal.aborted) throw new Error('ABORTED');
            const { gid, className: fallbackName } = classEntries[ci];
            try {
              const mainHtml = await fetchHtml(
                '/group/group_add.php',
                options.cookieHeader,
                { id: gid },
                options.signal,
                12000
              );
              const $main = cheerio.load(mainHtml);
              const groupName =
                cleanText($main('input[name="group_name"]').attr('value')) || fallbackName;

              let nStd = 0;
              let nSes = 0;
              let nAtt = 0;

              if (options.modules.roster) {
                const memHtml = await fetchHtml(
                  '/group/member_tab.php',
                  options.cookieHeader,
                  { id: gid },
                  options.signal,
                  12000
                );
                const $mem = cheerio.load(memHtml);
                const tMem = $mem('table#member_list, table').first();
                if (tMem.length > 0) {
                  tMem.find('tr').each((_, tr) => {
                    if ($mem(tr).find('th').length > 0) return;
                    const cols: string[] = [];
                    $mem(tr)
                      .find('td')
                      .each((__, td) => {
                        cols.push(cleanText($mem(td).text()));
                      });
                    if (cols.length < 7) return;
                    if (
                      ['STT', 'NO', 'NO.'].includes(cols[0].toUpperCase()) ||
                      cols[1].toUpperCase().includes('TÊN ĐĂNG NHẬP')
                    ) {
                      return;
                    }
                    out.students.push({
                      semester: t.season,
                      year: t.year,
                      half: DEFAULT_HALF,
                      class: groupName,
                      user: cols[1].toLowerCase(),
                      std_id_vn: nullIfEmpty(cols[2].toUpperCase()),
                      std_id_aus: nullIfEmpty(cols[3]),
                      name: nullIfEmpty(cols[4]),
                      joint_date: parseDateIso(cols[5], badDates),
                      status: nullIfEmpty(cols[6]),
                      fee: cols.length > 7 ? nullIfEmpty(cols[7]) : null,
                    });
                    nStd += 1;
                  });
                }
              }

              if (options.modules.schedule) {
                const planHtml = await fetchHtml(
                  '/group/plan_tab.php',
                  options.cookieHeader,
                  { id: gid },
                  options.signal,
                  12000
                );
                const $plan = cheerio.load(planHtml);
                for (const item of parsePlanPage($plan, badDates)) {
                  out.schedule.push({
                    semester: t.season,
                    year: t.year,
                    half: DEFAULT_HALF,
                    class: groupName,
                    lec_sequence: item.no,
                    desc: item.desc,
                    date: item.date,
                    slot: item.slot,
                    lecturer1: item.teacher,
                    lecturer2: item.lecturer2,
                    room: item.room,
                  });
                  nSes += 1;
                }
              }

              if (options.modules.attendance) {
                try {
                  const attHtml = await fetchHtml(
                    '/attendance/view_tab.php',
                    options.cookieHeader,
                    { show: '1', group: gid },
                    options.signal,
                    15000
                  );
                  const attRows = parseAttendanceTable(attHtml, t.season, t.year, groupName);
                  out.attendance.push(...attRows);
                  nAtt = attRows.length;
                } catch {
                  // Skip single-class attendance parse error
                }
              }

              emit({
                type: 'progress',
                phaseId: 'terms',
                current: ci + 1,
                total: classEntries.length,
                item: `${t.label} · ${groupName}`,
                detail: `${nStd} SV · ${nSes} buổi · ${nAtt} ĐD`,
                level: 'ok',
              });
            } catch (err) {
              if (err instanceof Error && err.message === 'ABORTED') throw err;
              if (err instanceof Error && err.message === 'COOKIE_EXPIRED') throw err;
              emit({
                type: 'progress',
                phaseId: 'terms',
                current: ci + 1,
                total: classEntries.length,
                item: `${t.label} · ID ${gid}`,
                detail: err instanceof Error ? err.message : String(err),
                level: 'error',
              });
            }
          }
        }

        scrapedTerms.set(t.label, out);

        // Push active operational tables (roster is synced to core_class_enrollments in Phase 5 after core_class_offerings)
        if (options.modules.schedule) {
          await safeTermReplace(t.season, t.year, t.label, 'sched_list', out.schedule);
        }
        if (options.modules.preterm) {
          await safeTermReplace(t.season, t.year, t.label, 'preterm_fail', out.preterm);
        }
        if (options.modules.attendance) {
          await safeTermReplace(t.season, t.year, t.label, 'attendance', out.attendance);
        }
      }

      emit({
        type: 'phase',
        phaseId: 'terms',
        label: 'Cào dữ liệu theo kỳ học',
        status: 'done',
        detail: `${scrapedTerms.size}/${terms.length} kỳ`,
      });
    } else {
      emit({ type: 'phase', phaseId: 'terms', label: 'Cào dữ liệu theo kỳ học', status: 'skipped' });
    }

    // PHASE 2: Lecturers master
    const lecturerRows: Array<Record<string, unknown>> = [];
    if (options.modules.lecturers) {
      if (options.signal.aborted) throw new Error('ABORTED');
      emit({ type: 'phase', phaseId: 'lecturers', label: 'Cào danh sách giảng viên', status: 'running' });
      const html = await fetchHtml('/lectuer/', options.cookieHeader, undefined, options.signal, 15000);
      const $ = cheerio.load(html);
      const seen = new Set<string>();
      const table = $('table').first();
      const headerLabels: string[] = [];
      table
        .find('thead th, thead td')
        .each((_, th) => {
          headerLabels.push(cleanText($(th).text()).toLowerCase());
        });
      if (headerLabels.length < 10) {
        headerLabels.length = 0;
        table
          .find('tr')
          .first()
          .find('th, td')
          .each((_, th) => {
            headerLabels.push(cleanText($(th).text()).toLowerCase());
          });
      }
      const findCol = (matcher: (label: string) => boolean, fallback: number): number => {
        const idx = headerLabels.findIndex(matcher);
        return idx >= 0 ? idx : fallback;
      };
      const colIdx = {
        stt: findCol((h) => h === '#' || h === 'stt' || h === 'no' || h === 'no.', 0),
        fullName: findCol((h) => h.includes('full name') || h.includes('họ tên'), 1),
        localUser: findCol((h) => h.includes('local user') || h.includes('user'), 2),
        email: findCol((h) => h === 'email', 3),
        emailAu: findCol((h) => h.includes('email au') || h.includes('swin'), 4),
        emailFpt: findCol((h) => h.includes('email fpt') || h.includes('fpt'), 5),
        major: findCol((h) => h.includes('major') || h.includes('ngành'), 6),
        phone: findCol((h) => h.includes('phone') || h.includes('sđt') || h.includes('tel'), 7),
        title: findCol((h) => h.includes('title') || h.includes('chức danh'), 8),
        rank: findCol((h) => h.includes('academic rank') || h.includes('rank') || h.includes('học vị'), 9),
        rate: findCol((h) => h.includes('rate'), 10),
        contract: findCol((h) => h.includes('fulltime') || h.includes('parttime') || h.includes('contract'), 11),
        hours: findCol((h) => h.includes('teaching hours') || h.includes('total teaching'), 12),
        cv: findCol((h) => h === 'cv', 13),
        action: findCol((h) => h === 'action', 14),
      };

      const cellAt = (tds: cheerio.Cheerio<any>, idx: number) =>
        idx >= 0 && idx < tds.length ? $(tds[idx]) : null;

      table.find('tr').each((_, tr) => {
        const tds = $(tr).find('td');
        const sttCell = cellAt(tds, colIdx.stt);
        const userCell = cellAt(tds, colIdx.localUser);
        if (tds.length < 10 || !sttCell || !/^\d+$/.test(cleanText(sttCell.text()))) return;
        const handle = normalizeHandle(userCell?.text());
        if (!handle || seen.has(handle)) return;
        seen.add(handle);

        let cvLink = '';
        const cvCell = cellAt(tds, colIdx.cv);
        if (cvCell) {
          const href = cvCell.find('a').first().attr('href') || '';
          if (href) {
            cvLink = href.startsWith('http')
              ? href
              : `${SWIN360_ORIGIN}/lectuer/${href.replace(/^\/+/, '')}`;
          }
        }

        const emailCell = cellAt(tds, colIdx.email);
        const emailAuCell = cellAt(tds, colIdx.emailAu);
        const emailFptCell = cellAt(tds, colIdx.emailFpt);
        const rateCell = cellAt(tds, colIdx.rate);
        const contractCell = cellAt(tds, colIdx.contract);
        const hoursCell = cellAt(tds, colIdx.hours);
        const actionCell = cellAt(tds, colIdx.action);

        lecturerRows.push({
          stt: parseIntVal(sttCell.text()),
          full_name: nullIfEmpty(cellAt(tds, colIdx.fullName)?.text()),
          local_user: handle,
          email: emailCell ? nullIfEmpty(extractEmail($, emailCell)) : null,
          email_au: emailAuCell ? nullIfEmpty(extractEmail($, emailAuCell)) : null,
          email_fpt: emailFptCell ? nullIfEmpty(extractEmail($, emailFptCell)) : null,
          major: nullIfEmpty(cellAt(tds, colIdx.major)?.text()),
          phone: nullIfEmpty(cellAt(tds, colIdx.phone)?.text()),
          title: nullIfEmpty(cellAt(tds, colIdx.title)?.text()),
          academic_rank: nullIfEmpty(cellAt(tds, colIdx.rank)?.text()),
          rate: rateCell ? nullIfEmpty(rateCell.text()) : null,
          fulltime_parttime: contractCell ? nullIfEmpty(contractCell.text()) : null,
          total_teaching_hours: hoursCell ? parseFloatVal(hoursCell.text()) : null,
          cv: nullIfEmpty(cvLink || cvCell?.text() || ''),
          action: actionCell ? nullIfEmpty(actionCell.text()) : null,
        });
      });
      // Lecturers feed directly into `core_people`
      emit({
        type: 'phase',
        phaseId: 'lecturers',
        label: 'Cào danh sách giảng viên',
        status: 'done',
        detail: `${lecturerRows.length} giảng viên → core_people`,
      });
    } else {
      emit({ type: 'phase', phaseId: 'lecturers', label: 'Cào danh sách giảng viên', status: 'skipped' });
    }

    // PHASE 3: Students master -> core_students
    const stdInfRows: Array<Record<string, unknown>> = [];
    const stdSttRows: Array<Record<string, unknown>> = [];
    let infHeaders: string[] = [];
    let sttHeaders: string[] = [];
    if (options.modules.students) {
      if (options.signal.aborted) throw new Error('ABORTED');
      emit({ type: 'phase', phaseId: 'students', label: 'Cào hồ sơ & trạng thái sinh viên', status: 'running' });

      // Helper: pick best table and build header-based column lookup
      const extractTableHeaders = ($: cheerio.CheerioAPI, tbl: cheerio.Cheerio<any>): string[] => {
        const labels: string[] = [];
        const theadCells = tbl.find('thead tr').last().find('th, td');
        if (theadCells.length >= 5) {
          theadCells.each((_, c) => {
            labels.push(cleanText($(c).text()).toLowerCase());
          });
          return labels;
        }
        tbl.find('tr').first().find('th, td').each((_, c) => {
          labels.push(cleanText($(c).text()).toLowerCase());
        });
        return labels;
      };

      const makeColFinder = (headers: string[]) => (matchers: Array<(h: string) => boolean>, fallback: number): number => {
        for (const m of matchers) {
          const idx = headers.findIndex(m);
          if (idx >= 0) return idx;
        }
        return fallback;
      };

      const pickCellText = ($: cheerio.CheerioAPI, tds: cheerio.Cheerio<any>, idx: number): string =>
        idx >= 0 && idx < tds.length ? cleanText($(tds[idx]).text()) : '';

      const pickCellEmail = ($: cheerio.CheerioAPI, tds: cheerio.Cheerio<any>, idx: number): string =>
        idx >= 0 && idx < tds.length ? extractEmail($, $(tds[idx])) : '';

      // 3a. Student profile details (/curriculum/student_list.php)
      const infHtml = await fetchHtml('/curriculum/student_list.php', options.cookieHeader, undefined, options.signal, 25000);
      const $inf = cheerio.load(infHtml);
      const seenInf = new Set<string>();
      let infTbl = $inf('table').first();
      $inf('table').each((_, el) => {
        const headers = extractTableHeaders($inf, $inf(el));
        const joined = headers.join(' | ');
        if (joined.includes('code') || joined.includes('roll') || joined.includes('major') || joined.includes('curriculum')) {
          infTbl = $inf(el);
          return false;
        }
      });
      infHeaders = extractTableHeaders($inf, infTbl);
      const findInf = makeColFinder(infHeaders);
      const hasInfHeaders = infHeaders.length >= 10;
      const infCol = hasInfHeaders
        ? {
            stt: findInf([(h) => h === '#' || h === 'stt' || h === 'no' || h === 'no.'], 0),
            student_code: findInf([(h) => (h.includes('student') && h.includes('code') && !h.includes('au') && !h.includes('swin')) || h.includes('roll') || h.includes('mã sv') || h.includes('mssv'), (h) => h === 'code'], 2),
            student_code_au: findInf([(h) => h.includes('code au') || h.includes('swin') || h.includes('id au') || h.includes('aus'), (h) => h.includes('au id')], 3),
            full_name: findInf([(h) => h.includes('full name') || h.includes('họ tên') || h === 'name'], 4),
            dob: findInf([(h) => h.includes('dob') || h.includes('birth') || h.includes('ngày sinh')], 5),
            gender: findInf([(h) => h.includes('gender') || h.includes('sex') || h.includes('giới tính')], 6),
            scholarship: findInf([(h) => h.includes('scholar') || h.includes('học bổng')], 7),
            email: findInf([(h) => h === 'email' || h.includes('email fpt') || h.includes('fpt email') || h.includes('school email')], 8),
            curriculum: findInf([(h) => h.includes('curriculum') || h.includes('chương trình')], 9),
            course: findInf([(h) => h === 'course' || (h.includes('course') && !h.includes('intake'))], 10),
            major: findInf([(h) => h === 'major' || h.includes('major') || h.includes('chuyên ngành')], 11),
            address: findInf([(h) => h.includes('address') || h.includes('địa chỉ')], 12),
            status: findInf([(h) => h === 'status' || h.includes('status') || h.includes('trạng thái')], 13),
            phone_student: findInf([(h) => (h.includes('phone') && !h.includes('parent')) || h.includes('student phone') || h.includes('sđt sv') || h === 'phone'], 14),
            phone_parent: findInf([(h) => h.includes('parent') && (h.includes('phone') || h.includes('tel') || h.includes('sđt'))], 15),
            personal_email: findInf([(h) => h.includes('personal') && h.includes('email')], 16),
            parent_email1: findInf([(h) => h.includes('parent') && h.includes('email')], 17),
            ccid: findInf([(h) => h.includes('cccd') || h.includes('ccid') || h.includes('cmnd') || h.includes('id card')], 18),
          }
        : {
            stt: 0,
            student_code: 2,
            student_code_au: 3,
            full_name: 4,
            dob: 5,
            gender: 6,
            scholarship: 7,
            email: 8,
            curriculum: 9,
            course: 10,
            major: 11,
            address: 12,
            status: 13,
            phone_student: 14,
            phone_parent: 15,
            personal_email: 16,
            parent_email1: 17,
            ccid: 18,
          };

      const infRows = infTbl.find('tbody tr').length ? infTbl.find('tbody tr') : infTbl.find('tr').slice(1);
      infRows.each((_, tr) => {
        const tds = $inf(tr).find('td');
        if (tds.length < 10) return;
        const code = pickCellText($inf, tds, infCol.student_code).toUpperCase();
        if (!code || !/^[A-Z0-9_-]{4,20}$/.test(code) || seenInf.has(code)) return;
        seenInf.add(code);
        stdInfRows.push({
          stt: parseIntVal(pickCellText($inf, tds, infCol.stt)),
          student_code: code,
          student_code_au: nullIfEmpty(pickCellText($inf, tds, infCol.student_code_au)),
          full_name: nullIfEmpty(pickCellText($inf, tds, infCol.full_name)),
          dob: parseDateIso(pickCellText($inf, tds, infCol.dob), badDates),
          gender: nullIfEmpty(pickCellText($inf, tds, infCol.gender)),
          scholarship: nullIfEmpty(pickCellText($inf, tds, infCol.scholarship)),
          email: nullIfEmpty(pickCellEmail($inf, tds, infCol.email)),
          curriculum: nullIfEmpty(pickCellText($inf, tds, infCol.curriculum)),
          course: nullIfEmpty(pickCellText($inf, tds, infCol.course)),
          major: nullIfEmpty(pickCellText($inf, tds, infCol.major)),
          address: nullIfEmpty(pickCellText($inf, tds, infCol.address)),
          status: nullIfEmpty(pickCellText($inf, tds, infCol.status)),
          phone_student: nullIfEmpty(pickCellText($inf, tds, infCol.phone_student)),
          phone_parent: nullIfEmpty(pickCellText($inf, tds, infCol.phone_parent)),
          personal_email: nullIfEmpty(pickCellEmail($inf, tds, infCol.personal_email)),
          parent_email1: nullIfEmpty(pickCellEmail($inf, tds, infCol.parent_email1)),
          ccid: nullIfEmpty(pickCellText($inf, tds, infCol.ccid)),
        });
      });

      // 3b. Student status report (/dropout/report_full_student.php)
      const sttHtml = await fetchHtml('/dropout/report_full_student.php', options.cookieHeader, undefined, options.signal, 25000);
      const $stt = cheerio.load(sttHtml);
      const seenStt = new Set<string>();
      let sttTbl = $stt('table#TBL, table.sortable').first();
      if (sttTbl.length === 0) {
        $stt('table').each((_, el) => {
          const headers = extractTableHeaders($stt, $stt(el));
          const joined = headers.join(' | ');
          if (joined.includes('login') && (joined.includes('status') || joined.includes('major') || joined.includes('intake'))) {
            sttTbl = $stt(el);
            return false;
          }
        });
      }
      sttHeaders = extractTableHeaders($stt, sttTbl);
      const findStt = makeColFinder(sttHeaders);
      const hasSttHeaders = sttHeaders.length >= 10;
      const sttCol = hasSttHeaders
        ? {
            stt: findStt([(h) => h === '#' || h === 'stt' || h === 'no' || h === 'no.'], 0),
            student_login: findStt([(h) => h.includes('login') || h === 'user' || h.includes('account')], 1),
            full_name: findStt([(h) => h.includes('full name') || h.includes('họ tên') || h === 'name'], 2),
            student_code: findStt([(h) => (h.includes('student') && h.includes('code') && !h.includes('au') && !h.includes('swin')) || h.includes('roll') || h.includes('mã sv') || h.includes('mssv'), (h) => h.includes('id vn')], 3),
            student_code_au: findStt([(h) => h.includes('code au') || h.includes('swin') || h.includes('id au') || h.includes('aus')], 4),
            gender: findStt([(h) => h.includes('gender') || h.includes('sex') || h.includes('giới tính')], 5),
            cccd: findStt([(h) => h.includes('cccd') || h.includes('ccid') || h.includes('cmnd') || h.includes('id card')], 6),
            dob: findStt([(h) => h.includes('dob') || h.includes('birth') || h.includes('ngày sinh')], 7),
            personal_email: findStt([(h) => h.includes('personal') && h.includes('email'), (h) => h === 'email'], 8),
            course_intake: findStt(
              [
                (h) => h.includes('course') && h.includes('intake') && h.indexOf('course') < h.indexOf('intake'),
                (h) => h === 'course',
                (h) => h === 'course intake',
              ],
              9
            ),
            major_intake: findStt([(h) => h.includes('major') && h.includes('intake'), (h) => h.includes('major')], 10),
            intake_gc: findStt([(h) => h.includes('intake') && h.includes('gc')], 11),
            intake: findStt([(h) => h === 'intake'], 12),
            intake_course: findStt(
              [
                (h) => h.includes('intake') && h.includes('course') && h.indexOf('intake') < h.indexOf('course'),
                (h) => h === 'intake course',
                (h) => h.startsWith('intake') && h.includes('course'),
              ],
              13
            ),
            change_status_term: findStt([(h) => h.includes('change') && h.includes('term'), (h) => h.includes('change status')], 14),
            semester_return: findStt([(h) => h.includes('return')], 15),
            scholarship: findStt([(h) => h.includes('scholar') || h.includes('học bổng')], 16),
            total_credit: findStt([(h) => h.includes('total') && h.includes('credit') && !h.includes('complete')], 17),
            total_credit_complete: findStt([(h) => h.includes('credit') && h.includes('complete')], 18),
            semester_credit: findStt([(h) => h.includes('semester') && h.includes('credit')], 19),
            total_group: findStt([(h) => h.includes('total') && h.includes('group')], 20),
            semester_group: findStt([(h) => h.includes('semester') && h.includes('group')], 21),
            status: findStt([(h) => h === 'status' || h.includes('trạng thái'), (h) => h.includes('status') && !h.includes('change')], 22),
            date_change: findStt([(h) => h.includes('date') && h.includes('change')], 23),
            description: findStt([(h) => h.includes('description') || h.includes('note') || h.includes('ghi chú')], 24),
          }
        : {
            stt: 0,
            student_login: 1,
            full_name: 2,
            student_code: 3,
            student_code_au: 4,
            gender: 5,
            cccd: 6,
            dob: 7,
            personal_email: 8,
            course_intake: 9,
            major_intake: 10,
            intake_gc: 11,
            intake: 12,
            intake_course: 13,
            change_status_term: 14,
            semester_return: 15,
            scholarship: 16,
            total_credit: 17,
            total_credit_complete: 18,
            semester_credit: 19,
            total_group: 20,
            semester_group: 21,
            status: 22,
            date_change: 23,
            description: 24,
          };

      const sttRows = sttTbl.find('tbody tr').length ? sttTbl.find('tbody tr') : sttTbl.find('tr').slice(1);
      sttRows.each((_, tr) => {
        const tds = $stt(tr).find('td');
        if (tds.length < 5) return;
        const loginTd = sttCol.student_login >= 0 && sttCol.student_login < tds.length ? $stt(tds[sttCol.student_login]) : null;
        const login = loginTd
          ? cleanText(loginTd.find('a').length ? loginTd.find('a').first().text() : loginTd.text()).toLowerCase()
          : '';
        const g = (idx: number) => pickCellText($stt, tds, idx);
        const code = g(sttCol.student_code).toUpperCase();
        const dedupKey = code || login;
        if (!dedupKey || seenStt.has(dedupKey)) return;
        seenStt.add(dedupKey);
        stdSttRows.push({
          stt: parseIntVal(g(sttCol.stt)),
          student_login: nullIfEmpty(login),
          full_name: nullIfEmpty(g(sttCol.full_name)),
          student_code: nullIfEmpty(code),
          student_code_au: nullIfEmpty(g(sttCol.student_code_au)),
          gender: nullIfEmpty(g(sttCol.gender)),
          cccd: nullIfEmpty(g(sttCol.cccd)),
          dob: parseDateIso(g(sttCol.dob), badDates),
          personal_email: nullIfEmpty(pickCellEmail($stt, tds, sttCol.personal_email)),
          course_intake: nullIfEmpty(g(sttCol.course_intake)),
          major_intake: nullIfEmpty(g(sttCol.major_intake)),
          intake_gc: nullIfEmpty(g(sttCol.intake_gc)),
          intake: nullIfEmpty(g(sttCol.intake)),
          intake_course: nullIfEmpty(g(sttCol.intake_course)),
          change_status_term: nullIfEmpty(g(sttCol.change_status_term)),
          semester_return: nullIfEmpty(g(sttCol.semester_return)),
          scholarship: nullIfEmpty(g(sttCol.scholarship)),
          total_credit: parseFloatVal(g(sttCol.total_credit)),
          total_credit_complete: parseFloatVal(g(sttCol.total_credit_complete)),
          semester_credit: parseFloatVal(g(sttCol.semester_credit)),
          total_group: parseIntVal(g(sttCol.total_group)),
          semester_group: parseIntVal(g(sttCol.semester_group)),
          status: nullIfEmpty(g(sttCol.status)),
          date_change: nullIfEmpty(g(sttCol.date_change)),
          description: nullIfEmpty(g(sttCol.description)),
        });
      });

      emit({
        type: 'log',
        level: 'info',
        message: `Header phát hiện — std_inf (${infHeaders.length} cột, ${stdInfRows.length} SV) · std_stt (${sttHeaders.length} cột, ${stdSttRows.length} SV).`,
      });

      // Student records merge directly into `core_students` (validated in Phase 5)
      emit({
        type: 'phase',
        phaseId: 'students',
        label: 'Cào hồ sơ & trạng thái sinh viên',
        status: 'done',
        detail: `${stdSttRows.length} hồ sơ, ${stdInfRows.length} bổ sung → core_students`,
      });
    } else {
      emit({ type: 'phase', phaseId: 'students', label: 'Cào hồ sơ & trạng thái sinh viên', status: 'skipped' });
    }

    // PHASE 4: Transcripts & Exemptions
    const coreTranscriptRows: Array<Record<string, unknown>> = [];
    const scrapedTranscriptStudentCodes = new Set<string>();
    if (options.modules.transcripts) {
      if (options.signal.aborted) throw new Error('ABORTED');
      emit({
        type: 'phase',
        phaseId: 'transcripts',
        label: 'Cào bảng điểm & miễn giảm',
        status: 'running',
      });

      // Use newly scraped student rows if available; otherwise pull all students from core_students
      let targets: Array<{ student_login: string; student_code: string; full_name: string }> = [];
      if (stdSttRows.length > 0) {
        targets = stdSttRows
          .filter((s) => Boolean(s.student_login) && Boolean(s.student_code))
          .map((s) => ({
            student_login: String(s.student_login).trim().toLowerCase(),
            student_code: String(s.student_code).trim().toUpperCase(),
            full_name: String(s.full_name || '').trim(),
          }));
      } else {
        const PAGE = 1000;
        for (let from = 0; from < 20000; from += PAGE) {
          if (options.signal.aborted) throw new Error('ABORTED');
          const { data: coreSt, error: stErr } = await supabase
            .from('core_students')
            .select('student_login, student_code, full_name')
            .order('student_code', { ascending: true })
            .range(from, from + PAGE - 1);
          if (stErr) {
            throw new Error(`Không thể tải danh sách SV từ core_students: ${stErr.message}`);
          }
          const batch = coreSt || [];
          for (const s of batch) {
            const lg = String((s as any).student_login || '').trim().toLowerCase();
            const code = String((s as any).student_code || '').trim().toUpperCase();
            if (lg && code) {
              targets.push({
                student_login: lg,
                student_code: code,
                full_name: String((s as any).full_name || '').trim(),
              });
            }
          }
          if (batch.length < PAGE) break;
        }
      }

      // Deduplicate by student_code
      const seenTranscriptCodes = new Set<string>();
      targets = targets.filter((t) => {
        if (seenTranscriptCodes.has(t.student_code)) return false;
        seenTranscriptCodes.add(t.student_code);
        return true;
      });

      emit({
        type: 'log',
        level: 'info',
        message: `Đang cào bảng điểm & miễn môn cho ${targets.length} sinh viên (tất cả status)...`,
      });

      const exmRows: Array<Record<string, unknown>> = [];

      for (let i = 0; i < targets.length; i++) {
        if (options.signal.aborted) throw new Error('ABORTED');
        const st = targets[i];
        try {
          const acaHtml = await fetchHtml(
            '/grade_view/grade_view_student_news.php',
            options.cookieHeader,
            { login: st.student_login },
            options.signal,
            20000
          );
          const $aca = cheerio.load(acaHtml);
          let currentCat = 'UNKNOWN';
          let nAca = 0;

          $aca('table').each((_, tbl) => {
            $aca(tbl)
              .find('tr')
              .each((__, tr) => {
                const cells = $aca(tr).find('td, th');
                if (cells.length === 0) return;
                const texts: string[] = [];
                cells.each((___, c) => {
                  texts.push(cleanText($aca(c).text()));
                });
                const first = texts[0].toUpperCase();
                const joined = texts.join(' ').toUpperCase();
                if (['CORE', 'MAJOR', 'ELECTIVE', 'GC'].includes(first)) {
                  for (const cat of ['CORE', 'MAJOR', 'ELECTIVE', 'GC']) {
                    if (joined.includes(cat)) {
                      currentCat = cat;
                      break;
                    }
                  }
                  return;
                }
                if (
                  ['NO.', 'UNIT CODE', 'UNIT NAME', 'CREDIT', 'MARK', 'STATUS'].some((h) =>
                    first.includes(h)
                  )
                ) {
                  return;
                }
                if (texts.length < 5) return;
                // Auto-detect shifted HTML table (when an extra leading column shifts No. into texts[1])
                const shiftOffset =
                  texts.length >= 7 &&
                  /^\d+$/.test(texts[1]) &&
                  /^[A-Z]{2,6}[-_]?\w+/i.test(texts[2])
                    ? 1
                    : 0;
                const rowNoRaw = texts[shiftOffset];
                const unitCode = (texts[1 + shiftOffset] || '').toUpperCase();
                const unitName = texts[2 + shiftOffset] || '';
                if (!unitCode || ['NO.', 'UNIT CODE', 'NAN', '--'].includes(unitCode)) {
                  return;
                }
                const creditRaw = texts[3 + shiftOffset];
                const markRaw = nullIfEmpty(texts[4 + shiftOffset]);
                const statusRaw = texts.length > 5 + shiftOffset ? nullIfEmpty(texts[5 + shiftOffset]) : null;
                const subjectSem = texts.length > 6 + shiftOffset ? nullIfEmpty(texts[6 + shiftOffset]) : null;
                const attemptRaw = texts.length > 7 + shiftOffset ? texts[7 + shiftOffset] : null;
                coreTranscriptRows.push({
                  student_code: st.student_code,
                  student_login: nullIfEmpty(st.student_login),
                  full_name: nullIfEmpty(st.full_name),
                  term_code: parseTranscriptTermCode(subjectSem),
                  category: currentCat || 'UNKNOWN',
                  row_no: parseIntVal(rowNoRaw),
                  subject_code: unitCode,
                  subject_name: unitName || '',
                  credit_points: parseFloatVal(creditRaw),
                  mark_numeric: parseFloatVal(markRaw),
                  mark_raw: markRaw,
                  status: statusRaw || '--',
                  subject_semester: subjectSem,
                  enrollment_attempt: parseIntVal(attemptRaw),
                  updated_at: new Date().toISOString(),
                });
                nAca += 1;
              });
          });

          if (nAca > 0) {
            scrapedTranscriptStudentCodes.add(st.student_code);
          }

          const exHtml = await fetchHtml(
            '/grade_view/mien_giam.php',
            options.cookieHeader,
            { user_login: st.student_login },
            options.signal,
            15000
          );
          const $ex = cheerio.load(exHtml);
          let nEx = 0;

          $ex('table').each((_, tbl) => {
            const rows = $ex(tbl).find('tr');
            if (rows.length < 2) return;
            const header: string[] = [];
            $ex(rows[0])
              .find('th, td')
              .each((__, c) => {
                header.push(cleanText($ex(c).text()).toLowerCase());
              });

            const findIdx = (kws: string[], fallback: number) => {
              for (const kw of kws) {
                const idx = header.findIndex((h) => h.includes(kw));
                if (idx >= 0) return idx;
              }
              return fallback;
            };
            const iStt = findIdx(['#', 'stt', 'no.', 'no'], 0);
            const iCode = findIdx(['mã môn', 'unit code', 'subject code', 'mã học phần', 'code'], 1);
            const iName = findIdx(['tên môn', 'subject name', 'unit name', 'tên học phần', 'name'], 2);
            const iCred = findIdx(['số tín chỉ', 'credit', 'tín chỉ', 'số tc', 'tc'], 3);
            const iNote = findIdx(['ghi chú', 'note', 'ghi chu', 'lý do', 'remark'], 4);

            rows.slice(1).each((__, tr) => {
              const cells = $ex(tr).find('td, th');
              if (cells.length < 3) return;
              const texts: string[] = [];
              cells.each((___, c) => {
                texts.push(cleanText($ex(c).text()));
              });
              if (
                ['#', 'STT', 'NO', 'NO.', 'SUBJECT CODE', 'UNIT CODE', 'MÃ MÔN'].includes(
                  texts[0].toUpperCase()
                )
              ) {
                return;
              }
              const g = (j: number) => (j < texts.length ? texts[j] : '');
              const code = g(iCode);
              const name = g(iName);
              if (!code && !name) return;
              exmRows.push({
                semester: latestTerm.season,
                year: latestTerm.year,
                half: DEFAULT_HALF,
                no: parseIntVal(g(iStt), nEx + 1),
                user: st.student_login,
                user_code: nullIfEmpty(st.student_code),
                subject_code: nullIfEmpty(code.toUpperCase()),
                subject_name: nullIfEmpty(name),
                number_credit: parseFloatVal(g(iCred)),
                note: nullIfEmpty(g(iNote)),
              });
              nEx += 1;
            });
          });

          if (i % 5 === 0 || i === targets.length - 1) {
            emit({
              type: 'progress',
              phaseId: 'transcripts',
              current: i + 1,
              total: targets.length,
              item: st.student_login,
              detail: `${nAca} môn · ${nEx} miễn giảm`,
              level: 'ok',
            });
          }
          if ((i + 1) % 10 === 0) await sleep(350, options.signal);
        } catch (err) {
          if (err instanceof Error && err.message === 'ABORTED') throw err;
          if (err instanceof Error && err.message === 'COOKIE_EXPIRED') throw err;
          emit({
            type: 'progress',
            phaseId: 'transcripts',
            current: i + 1,
            total: targets.length,
            item: st.student_login,
            detail: err instanceof Error ? err.message : String(err),
            level: 'error',
          });
        }
      }

      // Exemption is independent of core_students FK; core_transcripts writes in Phase 5 right after core_students upsert
      await safeFullReplace('exemption', exmRows);
      emit({
        type: 'phase',
        phaseId: 'transcripts',
        label: 'Cào bảng điểm & miễn giảm',
        status: 'done',
        detail: `${coreTranscriptRows.length} core_transcripts · ${exmRows.length} exemption`,
      });
    } else {
      emit({ type: 'phase', phaseId: 'transcripts', label: 'Cào bảng điểm & miễn giảm', status: 'skipped' });
    }

    // PHASE 5: Normalized core_* layer upserts
    {
      if (options.signal.aborted) throw new Error('ABORTED');
      emit({
        type: 'phase',
        phaseId: 'core',
        label: 'Đồng bộ hệ bảng core_*',
        status: 'running',
      });

      // 1. terms
      if (scrapedTerms.size > 0) {
        const termRecords = Array.from(scrapedTerms.entries()).map(([label, t]) => ({
          term_code: t.termCode,
          semester: t.season,
          year: t.year,
          term_label: label,
          sort_order: makeSortOrder(t.season, t.year),
          swin360_term_id: termMapIds.get(label) ?? null,
        }));
        await safeCoreUpsert('terms', termRecords, 'term_code');
      }

      // 2. core_students (with strict sanity validation to prevent column-shift corruption)
      if (stdInfRows.length > 0 || stdSttRows.length > 0) {
        const ADDRESS_HINT_RE =
          /\b(phường|phuong|quận|quan|huyện|huyen|thành phố|thanh pho|tỉnh|tinh|đường|duong|thôn|xã|ngõ|hẻm|số nhà|tp\.)\b/i;
        const STATUS_HINT_RE =
          /(intake|defer|waiting|graduat|drop|withdraw|transfer|suspend|cancel|study|active|reserve|reback|complet|pre\.?uni|orientation|english|b2|\bdo\b|\bne\b)/i;

        let abortReason = '';
        if (stdSttRows.length === 0) {
          abortReason =
            'Trang report_full_student.php trả về 0 dòng — tạm dừng ghi core_students để tránh ghi đè intake/status thành rỗng.';
        } else {
          const infByCode = new Map<string, Record<string, unknown>>();
          for (const r of stdInfRows) {
            if (r.student_code) infByCode.set(String(r.student_code), r);
          }
          const sttByCode = new Map<string, Record<string, unknown>>();
          for (const r of stdSttRows) {
            if (r.student_code) sttByCode.set(String(r.student_code), r);
          }
          const allCodes = Array.from(new Set([...infByCode.keys(), ...sttByCode.keys()])).sort();
          const loginCounts = new Map<string, number>();
          for (const code of allCodes) {
            const lg = sttByCode.get(code)?.student_login;
            if (lg) loginCounts.set(String(lg), (loginCounts.get(String(lg)) || 0) + 1);
          }

          const coreStudents = allCodes.map((code) => {
            const s = sttByCode.get(code) || {};
            const inf = infByCode.get(code) || {};
            const lg = s.student_login ? String(s.student_login) : null;
            return {
              student_code: code,
              student_login: lg && loginCounts.get(lg) === 1 ? lg : null,
              student_code_au: s.student_code_au || inf.student_code_au || null,
              full_name: s.full_name || inf.full_name || null,
              dob: s.dob || inf.dob || null,
              gender: s.gender || inf.gender || null,
              cccd: s.cccd || inf.ccid || null,
              email_fpt: inf.email || null,
              personal_email: s.personal_email || inf.personal_email || null,
              phone_student: inf.phone_student || null,
              phone_parent: inf.phone_parent || null,
              parent_email: inf.parent_email1 || null,
              address: inf.address || null,
              curriculum: inf.curriculum || null,
              course_intake: s.course_intake || inf.course || null,
              major_intake: s.major_intake || inf.major || null,
              intake: s.intake || null,
              intake_course: s.intake_course || null,
              intake_gc: s.intake_gc || null,
              scholarship: s.scholarship || inf.scholarship || null,
              status: s.status || inf.status || null,
              change_status_term: s.change_status_term || null,
              semester_return: s.semester_return || null,
              date_change: s.date_change || null,
              total_credit: s.total_credit ?? null,
              total_credit_complete: s.total_credit_complete ?? null,
              semester_credit: s.semester_credit ?? null,
              total_group: s.total_group ?? null,
              semester_group: s.semester_group ?? null,
              description: s.description || null,
            };
          });

          const sample = coreStudents.slice(0, 100);
          const nonEmptyCourse = sample.filter((r) => typeof r.course_intake === 'string' && r.course_intake.trim() !== '');
          const badCourseCount = nonEmptyCourse.filter((r) => ADDRESS_HINT_RE.test(String(r.course_intake))).length;
          const nonEmptyMajor = sample.filter((r) => typeof r.major_intake === 'string' && r.major_intake.trim() !== '');
          const badMajorCount = nonEmptyMajor.filter((r) => ADDRESS_HINT_RE.test(String(r.major_intake))).length;
          const nonEmptyStatus = sample.filter((r) => typeof r.status === 'string' && r.status.trim() !== '');
          const validStatusCount = nonEmptyStatus.filter((r) => STATUS_HINT_RE.test(String(r.status))).length;

          if (nonEmptyCourse.length >= 5 && badCourseCount / nonEmptyCourse.length >= 0.15) {
            abortReason = `Phát hiện lệch cột course_intake (có địa chỉ ở ${badCourseCount}/${nonEmptyCourse.length} dòng mẫu, vd: "${sample.find((r) => ADDRESS_HINT_RE.test(String(r.course_intake || '')))?.course_intake}") → HỦY ghi core_students để bảo vệ dữ liệu.`;
          } else if (nonEmptyMajor.length >= 5 && badMajorCount / nonEmptyMajor.length >= 0.15) {
            abortReason = `Phát hiện lệch cột major_intake (có địa chỉ ở ${badMajorCount}/${nonEmptyMajor.length} dòng mẫu, vd: "${sample.find((r) => ADDRESS_HINT_RE.test(String(r.major_intake || '')))?.major_intake}") → HỦY ghi core_students để bảo vệ dữ liệu.`;
          } else if (nonEmptyStatus.length >= 5 && validStatusCount / nonEmptyStatus.length < 0.4) {
            abortReason = `Phát hiện lệch cột status (chỉ ${validStatusCount}/${nonEmptyStatus.length} dòng mẫu hợp lệ) → HỦY ghi core_students để bảo vệ dữ liệu.`;
          } else {
            await safeCoreUpsert('core_students', coreStudents, 'student_code');
          }
        }

        if (abortReason) {
          tablesError += 1;
          emit({
            type: 'log',
            level: 'error',
            message: `${abortReason} | std_inf headers: [${infHeaders.join(', ')}] | std_stt headers: [${sttHeaders.join(', ')}]`,
          });
          emit({
            type: 'table',
            table: 'core_students',
            layer: 'core',
            scraped: stdSttRows.length + stdInfRows.length,
            written: 0,
            status: 'error',
            message: abortReason.slice(0, 180),
          });
          if (!options.dryRun) {
            await writeSyncLog(supabase, 'core_students', 0, 'error', abortReason.slice(0, 240));
          }
        }
      }

      // 2b. core_transcripts (safe per-student replace right after core_students FK exists)
      if (options.modules.transcripts) {
        totalScraped += coreTranscriptRows.length;
        if (coreTranscriptRows.length === 0 || scrapedTranscriptStudentCodes.size === 0) {
          tablesSkipped += 1;
          emit({
            type: 'table',
            table: 'core_transcripts',
            layer: 'core',
            scraped: 0,
            written: 0,
            status: 'skipped',
            message: '0 dòng cào được → giữ nguyên dữ liệu hiện có',
          });
          if (!options.dryRun) {
            await writeSyncLog(supabase, 'core_transcripts', 0, 'skipped', '0 rows scraped');
          }
        } else if (options.dryRun) {
          tablesOk += 1;
          emit({
            type: 'table',
            table: 'core_transcripts',
            layer: 'core',
            scraped: coreTranscriptRows.length,
            written: 0,
            status: 'dry_run',
            message: `Chạy thử (${scrapedTranscriptStudentCodes.size} SV, chưa ghi DB)`,
          });
        } else {
          try {
            const codes = Array.from(scrapedTranscriptStudentCodes);
            const CHUNK = 100;
            for (let i = 0; i < codes.length; i += CHUNK) {
              if (options.signal.aborted) throw new Error('ABORTED');
              const slice = codes.slice(i, i + CHUNK);
              const { error: delErr } = await supabase
                .from('core_transcripts')
                .delete()
                .in('student_code', slice);
              if (delErr) throw new Error(delErr.message);
            }

            const count = await insertBatches(
              supabase,
              'core_transcripts',
              coreTranscriptRows,
              options.signal
            );
            totalWritten += count;
            tablesOk += 1;
            emit({
              type: 'table',
              table: 'core_transcripts',
              layer: 'core',
              scraped: coreTranscriptRows.length,
              written: count,
              status: 'ok',
              message: `Cập nhật theo ${codes.length} SV`,
            });
            await writeSyncLog(
              supabase,
              'core_transcripts',
              count,
              'success',
              `student_replace:${codes.length}`
            );
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (msg === 'ABORTED') throw err;
            tablesError += 1;
            emit({
              type: 'table',
              table: 'core_transcripts',
              layer: 'core',
              scraped: coreTranscriptRows.length,
              written: 0,
              status: 'error',
              message: msg.slice(0, 180),
            });
            await writeSyncLog(supabase, 'core_transcripts', 0, 'error', msg);
          }
        }
      }

      // 3. core_people + core_courses + core_class_offerings + core_class_lecturers
      const peopleMap = new Map<string, Record<string, unknown>>();
      for (const l of lecturerRows) {
        const h = String(l.local_user || '');
        if (!h) continue;
        peopleMap.set(h, {
          handle: h,
          full_name: l.full_name || h,
          email_primary: l.email || null,
          email_fpt: l.email_fpt || null,
          email_swin: l.email_au || null,
          major: l.major || null,
          phone: l.phone || null,
          title: l.title || null,
          academic_rank: l.academic_rank || null,
          rate: l.rate || null,
          employment_type: l.fulltime_parttime || null,
          total_teaching_hours: l.total_teaching_hours ?? null,
          cv_url: l.cv || null,
          is_lecturer: true,
        });
      }

      const coursesMap = new Map<string, Record<string, unknown>>();
      const offeringsRows: Array<Record<string, unknown>> = [];
      const classLecPairs: Array<{ tcode: string; cname: string; handle: string; hours: number | null }> = [];

      for (const payload of scrapedTerms.values()) {
        for (const c of payload.course) {
          const scode = c.subject_code ? String(c.subject_code) : null;
          if (scode) {
            coursesMap.set(scode, {
              subject_code: scode,
              subject_name: c.subject_name || scode,
              major: inferMajor(scode),
            });
          }
          const cname = String(c.class_name || '');
          offeringsRows.push({
            term_code: payload.termCode,
            class_name: cname,
            subject_code: scode,
            block: c.block || null,
            blended: c.blended || null,
            slot: c.slot || null,
            number_of_student: c.number_of_student ?? 0,
            fail_count: c.fail ?? 0,
            start_day: c.start_day || null,
            end_day: c.end_day || null,
          });
          for (const [handle, hours] of parseLecturersWithHours(String(c.lecturers || ''))) {
            if (!peopleMap.has(handle)) {
              peopleMap.set(handle, { handle, full_name: handle, is_lecturer: true });
            }
            classLecPairs.push({ tcode: payload.termCode, cname, handle, hours });
          }
        }
      }

      if (peopleMap.size > 0) {
        await safeCoreUpsert('core_people', Array.from(peopleMap.values()), 'handle');
      }
      if (coursesMap.size > 0) {
        await safeCoreUpsert('core_courses', Array.from(coursesMap.values()), 'subject_code');
      }
      if (offeringsRows.length > 0) {
        await safeCoreUpsert('core_class_offerings', offeringsRows, 'term_code,class_name');
      }

      if (classLecPairs.length > 0) {
        if (options.dryRun) {
          totalScraped += classLecPairs.length;
          tablesOk += 1;
          emit({
            type: 'table',
            table: 'core_class_lecturers',
            layer: 'core',
            scraped: classLecPairs.length,
            written: 0,
            status: 'dry_run',
            message: 'Chạy thử (chưa nối FK offering_id)',
          });
        } else {
          const offeringIdMap = new Map<string, string>();
          for (const payload of scrapedTerms.values()) {
            const { data } = await supabase
              .from('core_class_offerings')
              .select('id, term_code, class_name')
              .eq('term_code', payload.termCode);
            for (const row of data || []) {
              offeringIdMap.set(`${row.term_code}::${row.class_name}`, String(row.id));
            }
          }
          const seenPairs = new Set<string>();
          const joinRecords: Array<Record<string, unknown>> = [];
          for (const p of classLecPairs) {
            const oid = offeringIdMap.get(`${p.tcode}::${p.cname}`);
            if (!oid) continue;
            const key = `${oid}::${p.handle}`;
            if (seenPairs.has(key)) continue;
            seenPairs.add(key);
            joinRecords.push({
              offering_id: oid,
              lecturer_handle: p.handle,
              allocated_hours: p.hours,
            });
          }
          await safeCoreUpsert('core_class_lecturers', joinRecords, 'offering_id,lecturer_handle');
        }
      }

      // 4. core_class_enrollments (replaces legacy std_list, linked to core_class_offerings.id)
      if (options.modules.roster && scrapedTerms.size > 0) {
        for (const [termLabel, payload] of scrapedTerms.entries()) {
          totalScraped += payload.students.length;
          if (payload.students.length === 0) {
            tablesSkipped += 1;
            emit({
              type: 'table',
              table: 'core_class_enrollments',
              layer: 'core',
              term: termLabel,
              scraped: 0,
              written: 0,
              status: 'skipped',
              message: '0 dòng cào được → giữ nguyên dữ liệu hiện có',
            });
            if (!options.dryRun) {
              await writeSyncLog(
                supabase,
                'core_class_enrollments',
                0,
                'skipped',
                '0 rows scraped',
                payload.season,
                payload.year
              );
            }
            continue;
          }

          if (options.dryRun) {
            tablesOk += 1;
            emit({
              type: 'table',
              table: 'core_class_enrollments',
              layer: 'core',
              term: termLabel,
              scraped: payload.students.length,
              written: 0,
              status: 'dry_run',
              message: 'Chạy thử (chưa ghi DB / nối FK offering_id)',
            });
            continue;
          }

          try {
            const offeringIdMap = new Map<string, string>();
            const { data: offRows } = await supabase
              .from('core_class_offerings')
              .select('id, class_name')
              .eq('term_code', payload.termCode);
            for (const row of offRows || []) {
              const key = String(row.class_name || '').trim().toUpperCase();
              if (key) offeringIdMap.set(key, String(row.id));
            }

            const enrollmentRows: Array<Record<string, unknown>> = payload.students.map((st) => {
              const className = String(st.class || '').trim();
              const offeringId = className
                ? offeringIdMap.get(className.toUpperCase()) || null
                : null;
              return {
                offering_id: offeringId,
                term_code: payload.termCode,
                semester: payload.season,
                year: payload.year,
                half: st.half ? String(st.half).trim() : DEFAULT_HALF,
                class_name: className,
                student_code: st.std_id_vn ? String(st.std_id_vn).trim().toUpperCase() : null,
                student_login: st.user ? String(st.user).trim().toLowerCase() : null,
                student_code_au: st.std_id_aus ? String(st.std_id_aus).trim() : null,
                full_name: st.name ? String(st.name).trim() : null,
                joint_date: st.joint_date || null,
                status: st.status ? String(st.status).trim() : null,
                fee: st.fee ? String(st.fee).trim() : null,
              };
            });

            const { error: delErr } = await supabase
              .from('core_class_enrollments')
              .delete()
              .eq('term_code', payload.termCode);
            if (delErr) throw new Error(delErr.message);

            const count = await insertBatches(
              supabase,
              'core_class_enrollments',
              enrollmentRows,
              options.signal
            );
            totalWritten += count;
            tablesOk += 1;
            const linkedCount = enrollmentRows.filter((r) => Boolean(r.offering_id)).length;
            emit({
              type: 'table',
              table: 'core_class_enrollments',
              layer: 'core',
              term: termLabel,
              scraped: payload.students.length,
              written: count,
              status: 'ok',
              message: `Đã làm mới theo kỳ (${linkedCount}/${count} dòng gắn offering_id)`,
            });
            await writeSyncLog(
              supabase,
              'core_class_enrollments',
              count,
              'success',
              `term_refresh (linked=${linkedCount})`,
              payload.season,
              payload.year
            );
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (msg === 'ABORTED') throw err;
            tablesError += 1;
            emit({
              type: 'table',
              table: 'core_class_enrollments',
              layer: 'core',
              term: termLabel,
              scraped: payload.students.length,
              written: 0,
              status: 'error',
              message: msg.slice(0, 180),
            });
            await writeSyncLog(
              supabase,
              'core_class_enrollments',
              0,
              'error',
              msg,
              payload.season,
              payload.year
            );
          }
        }
      }

      emit({
        type: 'phase',
        phaseId: 'core',
        label: 'Đồng bộ hệ bảng core_*',
        status: 'done',
      });
    }
  } catch (err) {
    if (err instanceof Error && err.message === 'ABORTED') {
      aborted = true;
      emit({ type: 'log', level: 'warn', message: 'Đã dừng tiến trình theo yêu cầu người dùng.' });
    } else if (err instanceof Error && err.message === 'COOKIE_EXPIRED') {
      tablesError += 1;
      emit({ type: 'log', level: 'error', message: 'PHPSESSID hết hạn giữa chừng — vui lòng dán cookie mới.' });
    } else {
      tablesError += 1;
      emit({
        type: 'log',
        level: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  } finally {
    emit({
      type: 'done',
      aborted,
      dryRun: options.dryRun,
      durationMs: Date.now() - startedAt,
      badDatesCount: badDates.length,
      badDatesSample: Array.from(new Set(badDates)).slice(0, 10),
      totals: {
        tablesOk,
        tablesSkipped,
        tablesError,
        totalScraped,
        totalWritten,
      },
    });
  }
}
