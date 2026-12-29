import type { IncomingMessage, ServerResponse } from 'node:http';
import { getSupabaseConfig, sendJson, verifyBearerUser } from '../../server/apiHelpers.js';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }

  const authResult = await verifyBearerUser(req.headers.authorization);
  if (!authResult.ok) {
    sendJson(res, 401, { error: authResult.error });
    return;
  }

  const { url, serviceRoleKey } = getSupabaseConfig();
  sendJson(res, 200, {
    hasServiceRoleKey: Boolean(serviceRoleKey),
    supabaseUrlConfigured: Boolean(url),
    runtime: 'vercel',
  });
}
