import type { IncomingMessage, ServerResponse } from 'node:http';
import { accountForLogin, fallbackLogin, localPersonalLogin, rememberedPasswordLogin, rememberedPersonalPassword, signedAccountLogin } from '../server/auth/fallbackLogin.mjs';
import { persistAccountPassword } from '../server/auth/persistPassword.mjs';
import { keepPersonalPasswordCookie, passwordCookie, passwordCookieMatches, passwordToken, passwordTokenMatches, refreshAccessCookie } from '../server/auth/rememberedAccess.mjs';
import { performLogin, type AuthResult } from '../server/auth/flow.mjs';
import { applyAuthResult, readRequestBody } from '../server/auth/http.mjs';
import { normalizeLoginId } from '../server/auth/credentials.mjs';
import { supabaseAuthStore, supabaseConfigError } from '../server/auth/supabaseStore.mjs';
import { findTeamAccount, INITIAL_TEAM_PASSWORD, PREVIOUS_TEAM_PASSWORD } from '../server/auth/teamAccounts.mjs';
import { dataDir } from '../server/dataDir.mjs';
import { openDocuments } from '../server/durable.mjs';
import { hasPasswordRecord, passwordRecordMatches } from '../server/passwordVault.mjs';

const TEAM_PASSWORDS = [INITIAL_TEAM_PASSWORD, PREVIOUS_TEAM_PASSWORD];

function unavailableLogin(dir: string, body: { email?: string; password?: string; remember?: string }, cookieHeader?: string) {
  return fallbackLogin(dir, body, cookieHeader) ?? { status: 503, body: { error: 'unavailable' } };
}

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

async function personalPasswordMatches(
  dir: string,
  email: string,
  password: string,
  cookieHeader: string | undefined,
  remember: string,
) {
  if (passwordCookieMatches(cookieHeader, email, password)) return true;
  if (passwordTokenMatches(remember, email, password)) return true;
  if (localPersonalLogin(dir, { email, password })) return true;
  try {
    return await passwordRecordMatches(dir, email, password);
  } catch {
    return false;
  }
}

async function personalPasswordExists(
  dir: string,
  email: string,
  cookieHeader: string | undefined,
  remember: string,
) {
  if (rememberedPersonalPassword(dir, email, cookieHeader, remember)) return true;
  try {
    return await hasPasswordRecord(dir, email);
  } catch {
    return false;
  }
}

async function issuePersonalSession(
  store: ReturnType<typeof supabaseAuthStore>,
  dir: string,
  loginId: string,
): Promise<AuthResult | null> {
  let user = null;
  try {
    user = (await store.findCredential(loginId))?.user ?? null;
  } catch {
    user = null;
  }
  if (!user) user = accountForLogin(dir, loginId);
  return signedAccountLogin(user);
}

function recoverPersonalPassword(
  dir: string,
  body: { email?: string; password?: string; remember?: string },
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
  let body: { email?: string; password?: string; remember?: string } = {};
  try {
    body = JSON.parse(await readRequestBody(req) || '{}') as { email?: string; password?: string; remember?: string };
  } catch {
    applyAuthResult(res, { status: 400, body: { error: 'fields' } });
    return;
  }
  const dir = dataDir();
  const documents = await openDocuments(dir);
  const cookieHeader = req.headers.cookie;
  const password = String(body.password ?? '');
  const remember = String(body.remember ?? '');
  try {
    const store = supabaseAuthStore();
    const loginId = normalizeLoginId(body.email ?? '');
    const personalExists = loginId ? await personalPasswordExists(dir, loginId, cookieHeader, remember) : false;
    const personalMatches = loginId ? await personalPasswordMatches(dir, loginId, password, cookieHeader, remember) : false;
    if (personalExists && TEAM_PASSWORDS.includes(password) && !personalMatches) {
      applyAuthResult(res, { status: 401, body: { error: 'invalid' } });
      return;
    }
    if (personalMatches && loginId) {
      const session = await issuePersonalSession(store, dir, loginId);
      if (session) {
        try {
          await persistAccountPassword(session.body.user, password, dir);
        } catch {
          console.error('[unica] password write', 'failed');
        }
        applyAuthResult(res, rememberLogin(session, password, cookieHeader));
        return;
      }
    }
    if (loginId && TEAM_PASSWORDS.includes(password) && !personalExists) {
      const existing = await store.findCredential(loginId);
      const member = findTeamAccount(dir, loginId);
      if (member && !existing) await store.createUser(member, INITIAL_TEAM_PASSWORD);
    }
    const result = await performLogin(store, body);
    let recovered = recoverPersonalPassword(dir, body, cookieHeader, result);
    if (recovered.status !== 200 && personalMatches && loginId) {
      recovered = await issuePersonalSession(store, dir, loginId) ?? recovered;
    }
    if (recovered.status === 200 && password && personalMatches) {
      try {
        await persistAccountPassword(recovered.body.user, password, dir);
      } catch {
        console.error('[unica] password write', 'failed');
      }
    } else if (recovered.status === 200 && password && !TEAM_PASSWORDS.includes(password)) {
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
