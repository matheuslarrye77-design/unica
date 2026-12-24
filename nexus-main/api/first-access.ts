import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { applyAuthResult } from '../server/auth/http.mjs';
import { persistAccountPassword } from '../server/auth/persistPassword.mjs';
import { holdsPersonalPassword, readPasswordCookie } from '../server/auth/rememberedAccess.mjs';
import { resolveRequestUser } from '../server/auth/requestUser.mjs';
import { supabaseConfigError } from '../server/auth/supabaseStore.mjs';
import { INITIAL_TEAM_PASSWORD, PREVIOUS_TEAM_PASSWORD } from '../server/auth/teamAccounts.mjs';
import { dataDir } from '../server/dataDir.mjs';
import { openDocuments, readDocument, writeDurableDocument } from '../server/durable.mjs';
import { respondFirstAccess } from '../server/firstAccess.mjs';
import { mergeFirstAccessPeople, readFirstAccessPeople, saveFirstAccessPerson } from '../server/firstAccessStore.mjs';
import { hasPasswordRecord } from '../server/passwordVault.mjs';

async function persistInstitution(dir: string) {
  const file = path.join(dir, 'institution.json');
  const local = JSON.parse(fs.readFileSync(file, 'utf8')) as { people?: Record<string, { ramal?: string; birthDate?: string; onboarded?: boolean }> };
  if (!local || typeof local !== 'object') return false;
  const remote = await readDocument('institution');
  const remoteStore = remote.ok && remote.payload && typeof remote.payload === 'object' ? remote.payload as { people?: Record<string, { ramal?: string; birthDate?: string; onboarded?: boolean }> } : {};
  const done = await readFirstAccessPeople(dir);
  const people = mergeFirstAccessPeople({ ...(remoteStore.people ?? {}), ...(local.people ?? {}) }, done);
  const payload = { ...remoteStore, ...local, people };
  fs.writeFileSync(file, JSON.stringify(payload));
  try {
    await writeDurableDocument('institution', payload);
  } catch {
    console.error('[unica] document write', 'failed');
  }
  return true;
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
  const dir = dataDir();
  const documents = await openDocuments(dir);
  try {
    const user = await resolveRequestUser(req, path.join(dir, 'auth.json'), []);
    await respondFirstAccess(req, res, {
      dir,
      user,
      setPassword: async (account, password) => persistAccountPassword(account, password, dir),
      persist: persistInstitution,
      readDone: async (folder) => {
        const done = await readFirstAccessPeople(folder);
        const email = String(user?.email ?? '').trim().toLowerCase();
        const personal = Boolean(email) && (
          holdsPersonalPassword(readPasswordCookie(req.headers.cookie), email, [INITIAL_TEAM_PASSWORD, PREVIOUS_TEAM_PASSWORD])
          || await hasPasswordRecord(folder, email)
        );
        if (!personal || !user?.id) return done;
        const current = done[user.id] || done[email] || { birthDate: '', onboarded: true };
        return { ...done, [user.id]: { ...current, onboarded: true }, [email]: { ...(done[email] || current), onboarded: true } };
      },
      writeDone: saveFirstAccessPerson,
    });
  } finally {
    try {
      await documents.flush();
    } catch {
      console.error('[unica] document write', 'failed');
    }
  }
}
