import path from 'node:path';
import { savePasswordRecord } from '../passwordVault.mjs';
import { setLocalPassword } from './localStore.mjs';
import { supabaseAuthStore, supabaseConfigError } from './supabaseStore.mjs';

export async function persistAccountPassword(account, password, dir) {
  const email = String(account?.email ?? '').trim().toLowerCase();
  const id = String(account?.id ?? '').trim();
  const next = String(password ?? '');
  if (!next || (!email && !id)) return false;
  const dbWrite = !supabaseConfigError()
    ? supabaseAuthStore().ensurePassword(account, next).catch(() => false)
    : Promise.resolve(false);
  const localWrite = email && dir
    ? (async () => {
      let localSaved = false;
      try {
        setLocalPassword(path.join(dir, 'auth.json'), email, next);
        localSaved = true;
      } catch {
        /* o arquivo local some na próxima instância */
      }
      try {
        const vault = await Promise.race([
          savePasswordRecord(dir, email, next),
          new Promise((resolve) => {
            setTimeout(() => resolve(false), 1500);
          }),
        ]);
        if (vault) localSaved = true;
      } catch {
        console.error('[unica] password write', 'failed');
      }
      return localSaved;
    })()
    : Promise.resolve(false);
  const [saved, localSaved] = await Promise.all([dbWrite, localWrite]);
  return Boolean(saved || localSaved || email || id);
}
