import '../server/net.mjs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { persistAccountPassword } from '../server/auth/persistPassword.mjs';
import { passwordCookie, passwordToken } from '../server/auth/rememberedAccess.mjs';
import { performPasswordChange } from '../server/auth/flow.mjs';
import { applyAuthResult, readRequestBody } from '../server/auth/http.mjs';
import { resolveRequestUser } from '../server/auth/requestUser.mjs';
import { supabaseAuthStore, supabaseConfigError } from '../server/auth/supabaseStore.mjs';
import { dataDir } from '../server/dataDir.mjs';
import path from 'node:path';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') {
    applyAuthResult(res, { status: 405, body: { error: 'method' } });
    return;
  }
  const missing = supabaseConfigError();
  if (missing) {
    applyAuthResult(res, missing);
    return;
  }
  let body: { current?: string; next?: string; email?: string } = {};
  try {
    body = JSON.parse(await readRequestBody(req) || '{}') as { current?: string; next?: string; email?: string };
  } catch {
    applyAuthResult(res, { status: 400, body: { error: 'fields' } });
    return;
  }
  const dir = dataDir();
  const user = await resolveRequestUser(req, path.join(dir, 'auth.json'), []);
  const result = await performPasswordChange(supabaseAuthStore(), { ...body, email: body.email || user?.email });
  if (result.status !== 200 || !user || !body.next) {
    applyAuthResult(res, result);
    return;
  }
  await persistAccountPassword(user, String(body.next), dir);
  const remembered = passwordCookie(user.email ?? '', String(body.next));
  const remember = passwordToken(user.email ?? '', String(body.next));
  applyAuthResult(res, {
    ...result,
    body: remember ? { ...result.body, remember } : result.body,
    cookies: remembered ? [remembered] : undefined,
  });
}
