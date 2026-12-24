import '../server/net.mjs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { accountForLogin, localPersonalLogin, rememberedPasswordLogin, signedAccountLogin } from '../server/auth/fallbackLogin.mjs';
import { persistAccountPassword } from '../server/auth/persistPassword.mjs';
import { keepPersonalPasswordCookie, passwordCookie, passwordCookieMatches, passwordToken, passwordTokenMatches, refreshAccessCookie } from '../server/auth/rememberedAccess.mjs';
import { applyAuthResult, readRequestBody } from '../server/auth/http.mjs';
import { normalizeLoginId, passwordMatches } from '../server/auth/credentials.mjs';
import { supabaseAuthStore, supabaseConfigError } from '../server/auth/supabaseStore.mjs';
import { INITIAL_TEAM_PASSWORD, PREVIOUS_TEAM_PASSWORD } from '../server/auth/teamAccounts.mjs';
import { dataDir } from '../server/dataDir.mjs';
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

function sessionFor(user: AuthResult['body']['user'] | null) {
  return signedAccountLogin(user ?? null);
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
  const loginId = normalizeLoginId(body.email ?? '');
  const password = String(body.password ?? '');
  const remember = String(body.remember ?? '');
  if (!loginId || !password) {
    applyAuthResult(res, { status: 400, body: { error: 'fields' } });
    return;
  }
  const dir = dataDir();
  const cookieHeader = req.headers.cookie;
  const remembered = passwordCookieMatches(cookieHeader, loginId, password) || passwordTokenMatches(remember, loginId, password);
  const local = Boolean(localPersonalLogin(dir, { email: loginId, password }));
  let credential: { user: NonNullable<AuthResult['body']['user']>; passwordSalt: string; passwordHash: string } | null = null;
  let databaseDown = false;
  if (!remembered && !local) {
    try {
      credential = await supabaseAuthStore().findCredential(loginId);
    } catch {
      databaseDown = true;
    }
  }
  const stored = Boolean(credential && passwordMatches(password, credential.passwordSalt, credential.passwordHash));
  if (stored || remembered || local) {
    const user = credential?.user ?? rememberedPasswordLogin(dir, body, cookieHeader)?.body.user ?? localPersonalLogin(dir, body)?.body.user ?? accountForLogin(dir, loginId);
    const session = sessionFor(user);
    if (!session) {
      applyAuthResult(res, { status: 503, body: { error: 'unavailable' } });
      return;
    }
    if (!TEAM_PASSWORDS.includes(password) && !stored) {
      try {
        await persistAccountPassword(session.body.user, password, dir);
      } catch {
        console.error('[unica] password write', 'failed');
      }
    }
    applyAuthResult(res, rememberLogin(session, password, cookieHeader));
    return;
  }
  if (databaseDown) {
    applyAuthResult(res, { status: 503, body: { error: 'unavailable' } });
    return;
  }
  if (!credential && TEAM_PASSWORDS.includes(password)) {
    const user = accountForLogin(dir, loginId);
    const session = sessionFor(user);
    if (session) {
      applyAuthResult(res, rememberLogin(session, password, cookieHeader));
      return;
    }
  }
  applyAuthResult(res, { status: 401, body: { error: 'invalid' } });
}
