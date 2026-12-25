import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  getSupabaseConfig,
  parseAndSanitizeCookies,
  readJsonBody,
  sendJson,
  verifyBearerUser,
} from '../../server/apiHelpers.js';
import {
  SEASON_ORDER,
  type SeasonName,
  type SyncModules,
  runSwin360Sync,
} from '../../server/swin360Sync.js';

export const config = {
  maxDuration: 300,
};

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }

  const authResult = await verifyBearerUser(req.headers.authorization);
  if (!authResult.ok) {
    sendJson(res, 401, { error: authResult.error });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 413, { error: 'Dữ liệu gửi lên quá lớn.' });
    return;
  }

  const rawCookies = typeof body.cookies === 'string' ? body.cookies : '';
  const { header: cookieHeader, hasPhpSessId } = parseAndSanitizeCookies(rawCookies);
  if (!hasPhpSessId || !cookieHeader) {
    sendJson(res, 400, { error: 'Thiếu hoặc sai định dạng PHPSESSID.' });
    return;
  }

  const isValidSeason = (v: unknown): v is SeasonName =>
    typeof v === 'string' && (SEASON_ORDER as readonly string[]).includes(v);

  const fromSeason = isValidSeason(body.fromSeason) ? body.fromSeason : 'Fall';
  const toSeason = isValidSeason(body.toSeason) ? body.toSeason : fromSeason;
  const fromYear = Number(body.fromYear);
  const toYear = Number(body.toYear);
  if (
    !Number.isInteger(fromYear) ||
    !Number.isInteger(toYear) ||
    fromYear < 2019 ||
    fromYear > 2035 ||
    toYear < 2019 ||
    toYear > 2035
  ) {
    sendJson(res, 400, { error: 'Năm học không hợp lệ (2019–2035).' });
    return;
  }

  const rawMod =
    body.modules && typeof body.modules === 'object'
      ? (body.modules as Record<string, unknown>)
      : {};
  const modules: SyncModules = {
    offerings: Boolean(rawMod.offerings),
    roster: Boolean(rawMod.roster),
    schedule: Boolean(rawMod.schedule),
    attendance: Boolean(rawMod.attendance),
    preterm: Boolean(rawMod.preterm),
    lecturers: Boolean(rawMod.lecturers),
    students: Boolean(rawMod.students),
    transcripts: Boolean(rawMod.transcripts),
  };

  const syncLegacy = Boolean(body.syncLegacy);
  const syncCore = Boolean(body.syncCore);
  const dryRun = Boolean(body.dryRun);

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const abortController = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  };
  res.on('close', onClose);

  const emit = (event: unknown) => {
    if (res.writableEnded || res.destroyed) return;
    res.write(`${JSON.stringify(event)}\n`);
  };

  const { url: supabaseUrl, anonKey, serviceRoleKey } = getSupabaseConfig();
  const usingServiceRole = Boolean(serviceRoleKey);

  try {
    await runSwin360Sync(
      {
        cookieHeader,
        fromSeason,
        fromYear,
        toSeason,
        toYear,
        modules,
        syncLegacy,
        syncCore,
        dryRun,
        supabaseUrl,
        supabaseKey: usingServiceRole ? serviceRoleKey : anonKey,
        userJwt: authResult.token,
        usingServiceRole,
        signal: abortController.signal,
      },
      emit
    );
  } finally {
    res.off('close', onClose);
    if (!res.writableEnded) {
      res.end();
    }
  }
}
