import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { applyAuthResult } from '../server/auth/http.mjs';
import { setLocalPassword } from '../server/auth/localStore.mjs';
import { resolveRequestUser } from '../server/auth/requestUser.mjs';
import { supabaseAuthStore, supabaseConfigError } from '../server/auth/supabaseStore.mjs';
import { dataDir } from '../server/dataDir.mjs';
import { openDocuments, readDocument, writeDurableDocument } from '../server/durable.mjs';
import { respondFirstAccess } from '../server/firstAccess.mjs';
import { mergeFirstAccessPeople, readFirstAccessPeople, saveFirstAccessPerson } from '../server/firstAccessStore.mjs';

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
    const store = supabaseAuthStore();
    await respondFirstAccess(req, res, {
      dir,
      user,
      setPassword: async (account, password) => {
        try {
          if (await store.setPasswordForUser(account.id, password)) return true;
        } catch {
          /* o banco de contas pode estar indisponível */
        }
        return setLocalPassword(path.join(dir, 'auth.json'), account.email ?? '', password);
      },
      persist: persistInstitution,
      readDone: readFirstAccessPeople,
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
