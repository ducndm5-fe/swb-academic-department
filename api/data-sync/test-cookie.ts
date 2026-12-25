import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  parseAndSanitizeCookies,
  readJsonBody,
  sendJson,
  verifyBearerUser,
} from '../../server/apiHelpers.js';
import { testSwin360Cookie } from '../../server/swin360Sync.js';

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

  const result = await testSwin360Cookie(cookieHeader);
  if (!result.ok) {
    sendJson(res, 401, { error: result.error || 'Cookie không hợp lệ.' });
    return;
  }

  sendJson(res, 200, { ok: true, terms: result.terms });
}
