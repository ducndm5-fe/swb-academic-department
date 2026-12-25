import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  MAX_PDF_BYTES,
  PDF_TIMEOUT_MS,
  SAFE_LOGIN_ID_RE,
  SAFE_STUDENT_ID_RE,
  SEARCH_TIMEOUT_MS,
  SWIN360_ORIGIN,
  fetchWithTimeout,
  isPdfMagicBytes,
  parseAndSanitizeCookies,
  readJsonBody,
  sendJson,
  verifyBearerUser,
} from '../../server/apiHelpers.js';

export const config = {
  maxDuration: 60,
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

  const rawStudentId = typeof body.studentId === 'string' ? body.studentId : '';
  const rawCookies = typeof body.cookies === 'string' ? body.cookies : '';

  const studentId = rawStudentId.trim().toUpperCase();
  if (!SAFE_STUDENT_ID_RE.test(studentId)) {
    sendJson(res, 400, { error: 'Mã sinh viên không hợp lệ.' });
    return;
  }

  const { header: cookieHeader, hasPhpSessId } = parseAndSanitizeCookies(rawCookies);
  if (!hasPhpSessId || !cookieHeader) {
    sendJson(res, 400, { error: 'Thiếu hoặc sai định dạng PHPSESSID.' });
    return;
  }

  const upstreamHeaders: Record<string, string> = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    Referer: `${SWIN360_ORIGIN}/`,
    Cookie: cookieHeader,
    Accept: 'application/json, application/pdf, */*',
  };

  try {
    // Step 1: Search student ID to resolve internal login ID
    const searchUrl = new URL('/search.php', SWIN360_ORIGIN);
    searchUrl.searchParams.set('type', 'student');
    searchUrl.searchParams.set('term', studentId);

    const searchRes = await fetchWithTimeout(
      searchUrl.toString(),
      { method: 'GET', headers: upstreamHeaders },
      SEARCH_TIMEOUT_MS
    );

    if (
      searchRes.status === 301 ||
      searchRes.status === 302 ||
      searchRes.status === 401 ||
      searchRes.status === 403
    ) {
      sendJson(res, 401, { error: 'PHPSESSID hết hạn hoặc không có quyền truy cập swin360.' });
      return;
    }

    if (!searchRes.ok) {
      sendJson(res, 502, { error: `search fail (${searchRes.status})` });
      return;
    }

    const searchText = await searchRes.text();
    let searchJson: unknown;
    try {
      searchJson = JSON.parse(searchText);
    } catch {
      sendJson(res, 401, { error: 'PHPSESSID có thể đã hết hạn (phản hồi không phải JSON).' });
      return;
    }

    if (!Array.isArray(searchJson) || searchJson.length === 0) {
      sendJson(res, 404, { error: 'not found' });
      return;
    }

    const firstItem = searchJson[0] as { id?: unknown };
    const login = typeof firstItem?.id === 'string' ? firstItem.id.trim() : '';
    if (!login || !SAFE_LOGIN_ID_RE.test(login)) {
      sendJson(res, 404, { error: 'no login' });
      return;
    }

    // Step 2: Fetch academic transcript PDF
    const transcriptUrl = new URL('/grade_view/academictranscript.php', SWIN360_ORIGIN);
    transcriptUrl.searchParams.set('student_list', login);

    const pdfRes = await fetchWithTimeout(
      transcriptUrl.toString(),
      {
        method: 'GET',
        headers: {
          ...upstreamHeaders,
          Accept: 'application/pdf, */*',
        },
      },
      PDF_TIMEOUT_MS
    );

    if (
      pdfRes.status === 301 ||
      pdfRes.status === 302 ||
      pdfRes.status === 401 ||
      pdfRes.status === 403
    ) {
      sendJson(res, 401, { error: 'PHPSESSID hết hạn hoặc bị từ chối khi tải PDF.' });
      return;
    }

    if (!pdfRes.ok) {
      sendJson(res, 502, { error: `not pdf / ${pdfRes.status}` });
      return;
    }

    const contentType = (pdfRes.headers.get('content-type') || '').toLowerCase();
    const contentLength = Number(pdfRes.headers.get('content-length') || '0');
    if (Number.isFinite(contentLength) && contentLength > MAX_PDF_BYTES) {
      sendJson(res, 413, { error: 'File PDF vượt quá giới hạn 15 MB.' });
      return;
    }

    const arrayBuf = await pdfRes.arrayBuffer();
    const pdfBuffer = Buffer.from(arrayBuf);

    if (pdfBuffer.length > MAX_PDF_BYTES) {
      sendJson(res, 413, { error: 'File PDF vượt quá giới hạn 15 MB.' });
      return;
    }

    if (!contentType.startsWith('application/pdf') && !isPdfMagicBytes(pdfBuffer)) {
      sendJson(res, 502, { error: `not pdf / ${pdfRes.status}` });
      return;
    }

    if (!isPdfMagicBytes(pdfBuffer)) {
      sendJson(res, 502, { error: 'Phản hồi không phải file PDF hợp lệ.' });
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${studentId}.pdf"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Student-Login', login);
    res.end(pdfBuffer);
  } catch (err: unknown) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    if (isAbort) {
      sendJson(res, 504, { error: 'timeout khi kết nối swin360' });
      return;
    }
    const message = err instanceof Error ? err.message : 'network error';
    sendJson(res, 502, { error: message.slice(0, 80) });
  }
}
