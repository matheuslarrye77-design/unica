import path from 'node:path';
import { setLocalPassword } from './localStore.mjs';
import { supabaseAuthStore, supabaseConfigError } from './supabaseStore.mjs';

export async function persistAccountPassword(account, password, dir) {
  const email = String(account?.email ?? '').trim().toLowerCase();
  const id = String(account?.id ?? '').trim();
  const next = String(password ?? '');
  if (!next || (!email && !id)) return false;
  if (!supabaseConfigError()) {
    const store = supabaseAuthStore();
    try {
      if (id && await store.setPasswordForUser(id, next)) {
        if (email && dir) setLocalPassword(path.join(dir, 'auth.json'), email, next);
        return true;
      }
    } catch {
      /* o banco de contas pode estar indisponível */
    }
    try {
      if (email && await store.setPasswordForEmail(email, next)) {
        if (dir) setLocalPassword(path.join(dir, 'auth.json'), email, next);
        return true;
      }
    } catch {
      /* a conta pode existir com outro id nesta base */
    }
  }
  if (!email || !dir) return false;
  return setLocalPassword(path.join(dir, 'auth.json'), email, next);
}
