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
    try {
      saved = await supabaseAuthStore().ensurePassword(account, next);
    } catch {
      saved = false;
    }
  }
  if (email && dir) {
    try {
      setLocalPassword(path.join(dir, 'auth.json'), email, next);
    } catch {
      /* o arquivo local some na próxima instância */
    }
    try {
      await savePasswordRecord(dir, email, next);
    } catch {
      console.error('[unica] password write', 'failed');
    }
  }
  if (!supabaseConfigError()) return saved;
  return Boolean(email && dir);
}
