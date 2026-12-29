import type { IncomingMessage, ServerResponse } from 'node:http';
import { createClient } from '@supabase/supabase-js';

// Fixed, allowlisted upstream host for Swin360 requests
export const SWIN360_ORIGIN = 'https://swin360.swin.edu.vn';
export const MAX_PDF_BYTES = 15 * 1024 * 1024; // 15 MB safety limit
export const SEARCH_TIMEOUT_MS = 15000;
export const PDF_TIMEOUT_MS = 25000;
export const MAX_JSON_BODY_BYTES = 128 * 1024; // 128 KB safety limit

export const SAFE_STUDENT_ID_RE = /^[A-Za-z0-9_-]{3,24}$/;
export const SAFE_LOGIN_ID_RE = /^[A-Za-z0-9._-]{1,64}$/;
const SAFE_COOKIE_NAME_RE = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/;
const SAFE_COOKIE_VALUE_RE = /^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]+$/;

export function getSupabaseConfig() {
  const url =
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    'https://dnyedtobclexcxrzubqv.supabase.co';

  const anonKey =
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRueWVkdG9iY2xleGN4cnp1YnF2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM1MDMzNzcsImV4cCI6MjEwOTA3OTM3N30.Vv8hDIurXXeUK934fvy75jGtfKIuzcxqyzv1XHpQwhI';

  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  return { url, anonKey, serviceRoleKey };
}

let cachedAuthClient: ReturnType<typeof createClient> | null = null;
function getSupabaseAuthClient() {
  if (!cachedAuthClient) {
    const { url, anonKey } = getSupabaseConfig();
    cachedAuthClient = createClient(url, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return cachedAuthClient;
}

export function parseAndSanitizeCookies(rawInput: string): {
  header: string;
  hasPhpSessId: boolean;
} {
  const cleaned = rawInput.replace(/[\r\n]+/g, ';').trim();
  if (!cleaned) {
    return { header: '', hasPhpSessId: false };
  }

  // Allow users to paste either "PHPSESSID=xxx; ..." or just the bare PHPSESSID token
  const parts = cleaned.includes('=')
    ? cleaned.split(';')
    : [`PHPSESSID=${cleaned}`];

  const safePairs: string[] = [];
  let hasPhpSessId = false;

  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;

    const name = trimmed.slice(0, eqIdx).trim();
    const value = trimmed.slice(eqIdx + 1).trim();

    if (!SAFE_COOKIE_NAME_RE.test(name) || !SAFE_COOKIE_VALUE_RE.test(value)) {
      continue;
    }

    if (name === 'PHPSESSID') {
      hasPhpSessId = true;
    }
    safePairs.push(`${name}=${value}`);
  }

  return {
    header: safePairs.join('; '),
    hasPhpSessId,
  };
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      redirect: 'manual',
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function verifyBearerUser(
  authorizationHeader?: string | string[]
): Promise<{ ok: boolean; token?: string; error?: string }> {
  const authHeader = Array.isArray(authorizationHeader)
    ? authorizationHeader[0] || ''
    : authorizationHeader || '';

  if (!authHeader.startsWith('Bearer ')) {
    return { ok: false, error: 'Vui lòng đăng nhập lại trước khi thực hiện thao tác.' };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return { ok: false, error: 'Thiếu token xác thực phiên đăng nhập.' };
  }

  try {
    const { data, error } = await getSupabaseAuthClient().auth.getUser(token);
    if (error || !data?.user) {
      return { ok: false, error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' };
    }
    return { ok: true, token };
  } catch {
    return { ok: false, error: 'Không thể xác thực phiên đăng nhập.' };
  }
}

export function isPdfMagicBytes(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  return (
    buffer[0] === 0x25 && // %
    buffer[1] === 0x50 && // P
    buffer[2] === 0x44 && // D
    buffer[3] === 0x46 && // F
    buffer[4] === 0x2d    // -
  );
}

export async function readJsonBody(
  req: IncomingMessage & { body?: unknown }
): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  if (Buffer.isBuffer(req.body)) {
    try {
      const parsed = JSON.parse(req.body.toString('utf8'));
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    req.on('data', (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > MAX_JSON_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {});
      } catch {
        resolve({});
      }
    });

    req.on('error', reject);
  });
}

export function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  if (res.headersSent) {
    res.end();
    return;
  }
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
}
