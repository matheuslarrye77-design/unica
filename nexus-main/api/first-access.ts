import '../server/net.mjs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { applyAuthResult } from '../server/auth/http.mjs';
import { persistAccountPassword } from '../server/auth/persistPassword.mjs';
import { holdsPersonalPassword, readPasswordCookie } from '../server/auth/rememberedAccess.mjs';
import { resolveRequestUser } from '../server/auth/requestUser.mjs';
import { supabaseConfigError } from '../server/auth/supabaseStore.mjs';
import { INITIAL_TEAM_PASSWORD, PREVIOUS_TEAM_PASSWORD } from '../server/auth/teamAccounts.mjs';
import { commitDocument, readDocument } from '../server/durable.mjs';
import { respondFirstAccess } from '../server/firstAccess.mjs';
import { mergeFirstAccessPeople, readFirstAccessPeople, saveFirstAccessPerson } from '../server/firstAccessStore.mjs';

async function persistInstitution() {
  const remote = await readDocument('institution');
  if (!remote.ok) return false;
  const remoteStore = remote.payload && typeof remote.payload === 'object' ? remote.payload as { people?: Record<string, { ramal?: string; birthDate?: string; onboarded?: boolean }> } : {};
  const done = await readFirstAccessPeople();
  const people = mergeFirstAccessPeople(remoteStore.people ?? {}, done);
  return commitDocument('institution', { ...remoteStore, people });
}

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const missing = supabaseConfigError();
  if (missing) {
    applyAuthResult(res, missing);
    return;
  }
  try {
    const user = await resolveRequestUser(req, '', []);
    await respondFirstAccess(req, res, {
      dir: '',
      user,
      setPassword: async (account, password) => persistAccountPassword(account, password, ''),
      persist: persistInstitution,
      readDone: async () => {
        const done = await readFirstAccessPeople();
        const email = String(user?.email ?? '').trim().toLowerCase();
        const personal = Boolean(email) && holdsPersonalPassword(readPasswordCookie(req.headers.cookie), email, [INITIAL_TEAM_PASSWORD, PREVIOUS_TEAM_PASSWORD]);
        if (!personal || !user?.id) return done;
        const current = done[user.id] || done[email] || { birthDate: '', onboarded: true };
        return { ...done, [user.id]: { ...current, onboarded: true }, [email]: { ...(done[email] || current), onboarded: true } };
      },
      writeDone: saveFirstAccessPerson,
    });
  } catch {
    if (!res.headersSent) applyAuthResult(res, { status: 503, body: { error: 'unavailable' } });
  }
}
