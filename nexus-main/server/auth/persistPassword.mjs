import path from 'node:path';
import { savePasswordRecord } from '../passwordVault.mjs';
import { setLocalPassword } from './localStore.mjs';
import { supabaseAuthStore, supabaseConfigError } from './supabaseStore.mjs';

export async function persistAccountPassword(account, password, dir) {
  const email = String(account?.email ?? '').trim().toLowerCase();
  const id = String(account?.id ?? '').trim();
  const next = String(password ?? '');
  if (!next || (!email && !id)) return false;
  let saved = false;
  if (!supabaseConfigError()) {
    const store = supabaseAuthStore();
    if (email) {
      try {
        saved = await store.setPasswordForEmail(email, next) || saved;
      } catch {
        /* a conta de login é a linha do e-mail */
      }
    }
    if (id) {
      try {
        saved = await store.setPasswordForUser(id, next) || saved;
      } catch {
        /* o id da sessão pode ser outro nesta base */
      }
    }
  }
  if (email && dir) {
    try {
      saved = setLocalPassword(path.join(dir, 'auth.json'), email, next) || saved;
    } catch {
      /* o arquivo local some na próxima instância */
    }
    try {
      saved = await savePasswordRecord(dir, email, next) || saved;
    } catch {
      console.error('[unica] password write', 'failed');
    }
  }
  return saved;
}
