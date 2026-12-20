import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { applyAuthResult } from '../server/auth/http.mjs';
import { resolveRequestUser } from '../server/auth/requestUser.mjs';
import { supabaseAuthStore, supabaseConfigError } from '../server/auth/supabaseStore.mjs';
import { dataDir } from '../server/dataDir.mjs';
import { openDocuments } from '../server/durable.mjs';
import { respondFirstAccess } from '../server/firstAccess.mjs';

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
      setPassword: (account, password) => store.setPasswordForUser(account.id, password),
    });
  } finally {
    try {
      await documents.flush();
    } catch {
      console.error('[unica] document write', 'failed');
    }
  }
}
