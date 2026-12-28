import '../server/net.mjs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { keepPersonalPasswordCookie, passwordCookie, passwordToken, refreshAccessCookie } from '../server/auth/rememberedAccess.mjs';
import { applyAuthResult, readRequestBody } from '../server/auth/http.mjs';
import { performLogin } from '../server/auth/flow.mjs';
import { supabaseAuthStore, supabaseConfigError } from '../server/auth/supabaseStore.mjs';
import { INITIAL_TEAM_PASSWORD, PREVIOUS_TEAM_PASSWORD } from '../server/auth/teamAccounts.mjs';
import { readDocument } from '../server/durable.mjs';
import type { AuthResult } from '../server/auth/flow.mjs';

const TEAM_PASSWORDS = [INITIAL_TEAM_PASSWORD, PREVIOUS_TEAM_PASSWORD];

function rememberLogin(result: AuthResult, password: string, cookieHeader?: string): AuthResult {
  if (result.status !== 200 || !password) return result;
  const email = String(result.body.user?.email ?? '');
  const cookies = [result.cookie].filter((item): item is string => Boolean(item));
  const personal = !TEAM_PASSWORDS.includes(password);
  if (personal && !keepPersonalPasswordCookie(cookieHeader, email, password, TEAM_PASSWORDS)) {
    const remembered = passwordCookie(email, password);
    if (remembered) cookies.push(remembered);
  }
  const access = refreshAccessCookie(cookieHeader, result.body.user);
  if (access) cookies.push(access);
  const remember = personal ? passwordToken(email, password) : '';
  const body = remember ? { ...result.body, remember } : result.body;
  return cookies.length ? { ...result, body, cookies } : { ...result, body };
}

async function accountHidden(userId: string) {
  const roster = await readDocument('roster');
  if (!roster.ok) return true;
  const hidden = Array.isArray((roster.payload as { hidden?: unknown } | null)?.hidden)
    ? ((roster.payload as { hidden: unknown[] }).hidden).map((id) => String(id))
    : [];
  return hidden.includes(userId);
}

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
  let body: { email?: string; password?: string; remember?: string } = {};
  try {
    body = JSON.parse(await readRequestBody(req) || '{}') as { email?: string; password?: string; remember?: string };
  } catch {
    applyAuthResult(res, { status: 400, body: { error: 'fields' } });
    return;
  }
  const result = await performLogin(supabaseAuthStore(), body);
  if (result.status === 200 && result.body.user?.id && await accountHidden(result.body.user.id)) {
    applyAuthResult(res, { status: 401, body: { error: 'invalid' } });
    return;
  }
  applyAuthResult(res, rememberLogin(result, String(body.password ?? ''), req.headers.cookie));
}
