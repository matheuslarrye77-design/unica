import { savePasswordRecord } from '../passwordVault.mjs';
import { supabaseAuthStore, supabaseConfigError } from './supabaseStore.mjs';

export async function persistAccountPassword(account, password, dir) {
  const email = String(account?.email ?? '').trim().toLowerCase();
  const id = String(account?.id ?? '').trim();
  const next = String(password ?? '');
  if (!next || (!email && !id)) return false;
  if (supabaseConfigError()) return false;
  try {
    const saved = await supabaseAuthStore().ensurePassword(account, next);
    if (!saved) return false;
    if (id) await supabaseAuthStore().deleteSessionsForUser(id);
  } catch {
    return false;
  }
  if (email) {
    const vault = await savePasswordRecord(dir, email, next);
    if (!vault) return false;
  }
  return true;
}
