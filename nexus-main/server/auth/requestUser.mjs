import { performSession } from './flow.mjs';
import { localUserFromRequest } from './localStore.mjs';
import { supabaseAuthStore, supabaseConfigError } from './supabaseStore.mjs';
import { readDocument } from '../durable.mjs';

async function accountHidden(userId) {
  const roster = await readDocument('roster');
  if (!roster.ok) return true;
  const hidden = Array.isArray(roster.payload?.hidden) ? roster.payload.hidden.map((id) => String(id)) : [];
  return hidden.includes(String(userId ?? ''));
}

export async function resolveRequestUser(req, file, accounts) {
  if (!supabaseConfigError()) {
    const result = await performSession(supabaseAuthStore(), req.headers?.cookie);
    if (result.status !== 200 || !result.body.user?.id) return null;
    if (await accountHidden(result.body.user.id)) return null;
    return result.body.user;
  }
  return localUserFromRequest(req, file, accounts);
}
