import type { IncomingMessage, ServerResponse } from 'node:http';
import { performLogin } from '../server/auth/flow.mjs';
import { applyAuthResult, readRequestBody } from '../server/auth/http.mjs';
import { normalizeLoginId, passwordMatches } from '../server/auth/credentials.mjs';
import { supabaseAuthStore, supabaseConfigError } from '../server/auth/supabaseStore.mjs';
import { findTeamAccount, INITIAL_TEAM_PASSWORD, PREVIOUS_TEAM_PASSWORD } from '../server/auth/teamAccounts.mjs';
import { dataDir } from '../server/dataDir.mjs';
import { openDocuments } from '../server/durable.mjs';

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
    applyAuthResult(res, await performLogin(store, body));
  } catch {
    applyAuthResult(res, { status: 503, body: { error: 'unavailable' } });
  } finally {
    try {
      await documents.flush();
    } catch {
      console.error('[unica] document write', 'failed');
    }
  }
}
