import { performSession } from './flow.mjs';
import { localUserFromRequest } from './localStore.mjs';
import { supabaseAuthStore, supabaseConfigError } from './supabaseStore.mjs';

export async function resolveRequestUser(req, file, accounts) {
  if (!supabaseConfigError()) {
    const result = await performSession(supabaseAuthStore(), req.headers?.cookie);
    return result.status === 200 ? result.body.user : null;
  }
  return localUserFromRequest(req, file, accounts);
}
