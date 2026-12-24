import type { IncomingMessage, ServerResponse } from 'node:http';
import { fallbackLogin, localPersonalLogin, rememberedPasswordLogin } from '../server/auth/fallbackLogin.mjs';
import { persistAccountPassword } from '../server/auth/persistPassword.mjs';
import { keepPersonalPasswordCookie, passwordCookie, refreshAccessCookie } from '../server/auth/rememberedAccess.mjs';
import { performLogin, type AuthResult } from '../server/auth/flow.mjs';
import { applyAuthResult, readRequestBody } from '../server/auth/http.mjs';
import { normalizeLoginId, passwordMatches } from '../server/auth/credentials.mjs';
import { supabaseAuthStore, supabaseConfigError } from '../server/auth/supabaseStore.mjs';
import { findTeamAccount, INITIAL_TEAM_PASSWORD, PREVIOUS_TEAM_PASSWORD } from '../server/auth/teamAccounts.mjs';
import { dataDir } from '../server/dataDir.mjs';
import { openDocuments } from '../server/durable.mjs';

const TEAM_PASSWORDS = [INITIAL_TEAM_PASSWORD, PREVIOUS_TEAM_PASSWORD];

function unavailableLogin(dir: string, body: { email?: string; password?: string }, cookieHeader?: string) {
  return fallbackLogin(dir, body, cookieHeader) ?? { status: 503, body: { error: 'unavailable' } };
}

function rememberLogin(result: AuthResult, password: string, cookieHeader?: string): AuthResult {
  if (result.status !== 200 || !password) return result;
  const email = String(result.body.user?.email ?? '');
  const cookies = [result.cookie].filter((item): item is string => Boolean(item));
  if (!keepPersonalPasswordCookie(cookieHeader, email, password, TEAM_PASSWORDS)) {
    const remembered = passwordCookie(email, password);
    if (remembered) cookies.push(remembered);
  }
  const access = refreshAccessCookie(cookieHeader, result.body.user);
  if (access) cookies.push(access);
  return cookies.length ? { ...result, cookies } : result;
}

function recoverPersonalPassword(
  dir: string,
  body: { email?: string; password?: string },
  cookieHeader: string | undefined,
  result: AuthResult,
) {
  if (result.status === 503 && result.body.error === 'unavailable') return unavailableLogin(dir, body, cookieHeader);
  if (result.status === 401) return rememberedPasswordLogin(dir, body, cookieHeader) ?? localPersonalLogin(dir, body) ?? result;
  return result;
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
  let body: { email?: string; password?: string } = {};
  try {
    body = JSON.parse(await readRequestBody(req) || '{}') as { email?: string; password?: string };
  } catch {
    applyAuthResult(res, { status: 400, body: { error: 'fields' } });
    return;
  }
  const dir = dataDir();
  const documents = await openDocuments(dir);
  const cookieHeader = req.headers.cookie;
  const password = String(body.password ?? '');
  try {
    const store = supabaseAuthStore();
    const loginId = normalizeLoginId(body.email ?? '');
    if (loginId) {
      const existing = await store.findCredential(loginId);
      const member = findTeamAccount(dir, loginId);
      if (member && !existing) await store.createUser(member, INITIAL_TEAM_PASSWORD);
      if (member && existing && passwordMatches(PREVIOUS_TEAM_PASSWORD, existing.passwordSalt, existing.passwordHash)) {
        await store.setPasswordForUser(existing.user.id, INITIAL_TEAM_PASSWORD);
      }
    }
    const result = await performLogin(store, body);
    const recovered = recoverPersonalPassword(dir, body, cookieHeader, result);
    if (recovered.status === 200 && password && !TEAM_PASSWORDS.includes(password)) {
      try {
        await persistAccountPassword(recovered.body.user, password, dir);
      } catch {
        console.error('[unica] password write', 'failed');
      }
    }
    applyAuthResult(res, rememberLogin(recovered, password, cookieHeader));
  } catch {
    applyAuthResult(res, rememberLogin(unavailableLogin(dir, body, cookieHeader), password, cookieHeader));
  } finally {
    try {
      await documents.flush();
    } catch {
      console.error('[unica] document write', 'failed');
    }
  }
}
