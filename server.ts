import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import {
  MAX_PDF_BYTES,
  PDF_TIMEOUT_MS,
  SAFE_LOGIN_ID_RE,
  SAFE_STUDENT_ID_RE,
  SEARCH_TIMEOUT_MS,
  SWIN360_ORIGIN,
  fetchWithTimeout,
  getSupabaseConfig,
  isPdfMagicBytes,
  parseAndSanitizeCookies,
  verifyBearerUser,
} from './server/apiHelpers.ts';
import {
  SEASON_ORDER,
  type SeasonName,
  type SyncModules,
  runSwin360Sync,
  testSwin360Cookie,
} from './server/swin360Sync.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '128kb' }));

  app.post('/api/transcript-pool/fetch', async (req: Request, res: Response) => {
    const authResult = await verifyBearerUser(req.headers.authorization);
    if (!authResult.ok) {
      res.status(401).json({ error: authResult.error });
      return;
    }

    const rawStudentId = typeof req.body?.studentId === 'string' ? req.body.studentId : '';
    const rawCookies = typeof req.body?.cookies === 'string' ? req.body.cookies : '';

    const studentId = rawStudentId.trim().toUpperCase();
    if (!SAFE_STUDENT_ID_RE.test(studentId)) {
      res.status(400).json({ error: 'Mã sinh viên không hợp lệ.' });
      return;
    }

    const { header: cookieHeader, hasPhpSessId } = parseAndSanitizeCookies(rawCookies);
    if (!hasPhpSessId || !cookieHeader) {
      res.status(400).json({ error: 'Thiếu hoặc sai định dạng PHPSESSID.' });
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

      if (searchRes.status === 301 || searchRes.status === 302 || searchRes.status === 401 || searchRes.status === 403) {
        res.status(401).json({ error: 'PHPSESSID hết hạn hoặc không có quyền truy cập swin360.' });
        return;
      }

      if (!searchRes.ok) {
        res.status(502).json({ error: `search fail (${searchRes.status})` });
        return;
      }

      const searchText = await searchRes.text();
      let searchJson: unknown;
      try {
        searchJson = JSON.parse(searchText);
      } catch {
        res.status(401).json({ error: 'PHPSESSID có thể đã hết hạn (phản hồi không phải JSON).' });
        return;
      }

      if (!Array.isArray(searchJson) || searchJson.length === 0) {
        res.status(404).json({ error: 'not found' });
        return;
      }

      const firstItem = searchJson[0] as { id?: unknown };
      const login = typeof firstItem?.id === 'string' ? firstItem.id.trim() : '';
      if (!login || !SAFE_LOGIN_ID_RE.test(login)) {
        res.status(404).json({ error: 'no login' });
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

      if (pdfRes.status === 301 || pdfRes.status === 302 || pdfRes.status === 401 || pdfRes.status === 403) {
        res.status(401).json({ error: 'PHPSESSID hết hạn hoặc bị từ chối khi tải PDF.' });
        return;
      }

      if (!pdfRes.ok) {
        res.status(502).json({ error: `not pdf / ${pdfRes.status}` });
        return;
      }

      const contentType = (pdfRes.headers.get('content-type') || '').toLowerCase();
      const contentLength = Number(pdfRes.headers.get('content-length') || '0');
      if (Number.isFinite(contentLength) && contentLength > MAX_PDF_BYTES) {
        res.status(413).json({ error: 'File PDF vượt quá giới hạn 15 MB.' });
        return;
      }

      const arrayBuf = await pdfRes.arrayBuffer();
      const pdfBuffer = Buffer.from(arrayBuf);

      if (pdfBuffer.length > MAX_PDF_BYTES) {
        res.status(413).json({ error: 'File PDF vượt quá giới hạn 15 MB.' });
        return;
      }

      if (!contentType.startsWith('application/pdf') && !isPdfMagicBytes(pdfBuffer)) {
        res.status(502).json({ error: `not pdf / ${pdfRes.status}` });
        return;
      }

      if (!isPdfMagicBytes(pdfBuffer)) {
        res.status(502).json({ error: 'Phản hồi không phải file PDF hợp lệ.' });
        return;
      }

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${studentId}.pdf"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Student-Login', login);
      res.status(200).send(pdfBuffer);
    } catch (err: unknown) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      if (isAbort) {
        res.status(504).json({ error: 'timeout khi kết nối swin360' });
        return;
      }
      const message = err instanceof Error ? err.message : 'network error';
      res.status(502).json({ error: message.slice(0, 80) });
    }
  });

  // =========================================================================
  // Data Sync Manager API (port of recommendation/03_from_swin360_to_supabase_v2.py)
  // =========================================================================
  app.get('/api/data-sync/status', async (req: Request, res: Response) => {
    const authResult = await verifyBearerUser(req.headers.authorization);
    if (!authResult.ok) {
      res.status(401).json({ error: authResult.error });
      return;
    }
    const { url, serviceRoleKey } = getSupabaseConfig();
    res.json({
      hasServiceRoleKey: Boolean(serviceRoleKey),
      supabaseUrlConfigured: Boolean(url),
      runtime: 'express',
    });
  });

  app.post('/api/data-sync/test-cookie', async (req: Request, res: Response) => {
    const authResult = await verifyBearerUser(req.headers.authorization);
    if (!authResult.ok) {
      res.status(401).json({ error: authResult.error });
      return;
    }
    const rawCookies = typeof req.body?.cookies === 'string' ? req.body.cookies : '';
    const { header: cookieHeader, hasPhpSessId } = parseAndSanitizeCookies(rawCookies);
    if (!hasPhpSessId || !cookieHeader) {
      res.status(400).json({ error: 'Thiếu hoặc sai định dạng PHPSESSID.' });
      return;
    }

    const result = await testSwin360Cookie(cookieHeader);
    if (!result.ok) {
      res.status(401).json({ error: result.error || 'Cookie không hợp lệ.' });
      return;
    }
    res.json({ ok: true, terms: result.terms });
  });

  app.post('/api/data-sync/run', async (req: Request, res: Response) => {
    const authResult = await verifyBearerUser(req.headers.authorization);
    if (!authResult.ok) {
      res.status(401).json({ error: authResult.error });
      return;
    }

    const rawCookies = typeof req.body?.cookies === 'string' ? req.body.cookies : '';
    const { header: cookieHeader, hasPhpSessId } = parseAndSanitizeCookies(rawCookies);
    if (!hasPhpSessId || !cookieHeader) {
      res.status(400).json({ error: 'Thiếu hoặc sai định dạng PHPSESSID.' });
      return;
    }

    const isValidSeason = (v: unknown): v is SeasonName =>
      typeof v === 'string' && (SEASON_ORDER as readonly string[]).includes(v);

    const fromSeason = isValidSeason(req.body?.fromSeason) ? req.body.fromSeason : 'Fall';
    const toSeason = isValidSeason(req.body?.toSeason) ? req.body.toSeason : fromSeason;
    const fromYear = Number(req.body?.fromYear);
    const toYear = Number(req.body?.toYear);
    if (
      !Number.isInteger(fromYear) ||
      !Number.isInteger(toYear) ||
      fromYear < 2019 ||
      fromYear > 2035 ||
      toYear < 2019 ||
      toYear > 2035
    ) {
      res.status(400).json({ error: 'Năm học không hợp lệ (2019–2035).' });
      return;
    }

    const rawMod = (req.body?.modules && typeof req.body.modules === 'object') ? req.body.modules : {};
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

    const syncLegacy = Boolean(req.body?.syncLegacy);
    const syncCore = Boolean(req.body?.syncCore);
    const dryRun = Boolean(req.body?.dryRun);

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
  });

  if (!IS_PRODUCTION) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtmlPath = path.resolve(distDir, 'index.html');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.use((req, res, next) => {
        if (req.method === 'GET' && !req.path.startsWith('/api/')) {
          res.sendFile(indexHtmlPath);
          return;
        }
        next();
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

void startServer();
