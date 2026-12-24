import '../net.mjs';
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { noteSupabaseFailure, noteSupabaseSuccess, supabaseAvailable, supabaseTimeoutMs, withTimeout } from '../remoteGate.mjs';
import { hashPassword, normalizeLoginId, passwordMatches } from './credentials.mjs';

export function serverSecretKey(env = process.env) {
  return String(env.SUPABASE_SECRET_KEY || env.SUPABASE_SECRET_KEY_Key || env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
}

function acceptsServerSecret(key) {
  if (key.startsWith('sb_secret_')) return true;
  if (key.startsWith('sb_')) return false;
  return key.split('.').length === 3;
}

export function supabaseConfigError(env = process.env) {
  const key = serverSecretKey(env);
  if (!env.SUPABASE_URL || !acceptsServerSecret(key)) {
    console.error('[unica-auth] missing server configuration');
    return { status: 503, body: { error: 'config' } };
  }
  return null;
}

function client(env = process.env) {
  return createClient(env.SUPABASE_URL, serverSecretKey(env), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function fail(error) {
  const code = error?.code || 'unknown';
  console.error('[unica-auth] database', code);
  noteSupabaseFailure(code);
  throw new Error('unavailable');
}

async function run(task) {
  if (!supabaseAvailable()) fail({ code: 'timeout' });
  try {
    const result = await withTimeout(task, supabaseTimeoutMs());
    if (result?.error) fail(result.error);
    noteSupabaseSuccess();
    return result;
  } catch (error) {
    if (error?.message === 'unavailable') throw error;
    fail(error);
  }
}

async function runAccount(task, ms = 8000, attempts = 2) {
  let last = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const result = await withTimeout(task, ms);
      if (result?.error) {
        last = result.error;
        continue;
      }
      noteSupabaseSuccess();
      return result;
    } catch (error) {
      last = error;
    }
  }
  console.error('[unica-auth] database', last?.code || 'timeout');
  throw new Error('unavailable');
}

function passwordSaved(rows, password) {
  const list = Array.isArray(rows) ? rows : [];
  return list.some((row) => passwordMatches(password, row.password_salt, row.password_hash));
}

async function accountRest(path, { method = 'GET', body } = {}, env = process.env) {
  const base = String(env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = serverSecretKey(env);
  if (!base || !key) throw new Error('unavailable');
  let response;
  try {
    response = await fetch(`${base}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    console.error('[unica-auth] database', error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'timeout' : 'network');
    throw new Error('unavailable');
  }
  if (!response.ok) {
    console.error('[unica-auth] database', String(response.status));
    throw new Error('unavailable');
  }
  noteSupabaseSuccess();
  if (response.status === 204) return [];
  const data = await response.json().catch(() => []);
  return Array.isArray(data) ? data : [];
}

function emailFilter(loginId) {
  return `email=eq.${encodeURIComponent(loginId)}`;
}

function publicUser(row) {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    department: row.department ?? '',
    avatar: row.avatar ?? '',
    email: row.email,
  };
}

export function supabaseAuthStore(env = process.env) {
  const db = client(env);
  return {
    async findCredential(loginId) {
      const rows = await accountRest(`unica_users?${emailFilter(loginId)}&select=id,name,role,department,avatar,email,password_hash,password_salt&limit=1`);
      const row = rows[0];
      if (!row) return null;
      return { user: publicUser(row), passwordSalt: row.password_salt, passwordHash: row.password_hash };
    },
    async createSession({ tokenHash, userId, expiresAt }) {
      await run(db.from('unica_sessions').insert({
        token_hash: tokenHash,
        user_id: userId,
        expires_at: expiresAt,
      }));
    },
    async getSession(hash) {
      const session = await run(db
        .from('unica_sessions')
        .select('user_id, expires_at')
        .eq('token_hash', hash)
        .maybeSingle());
      if (!session.data) return { status: 'missing' };
      if (Date.parse(session.data.expires_at) <= Date.now()) return { status: 'expired' };
      const user = await run(db
        .from('unica_users')
        .select('id, name, role, department, avatar, email')
        .eq('id', session.data.user_id)
        .maybeSingle());
      if (!user.data) return { status: 'missing' };
      return { status: 'ok', user: publicUser(user.data) };
    },
    async deleteSession(hash) {
      await run(db.from('unica_sessions').delete().eq('token_hash', hash));
    },
    async updatePassword(currentPassword, nextPassword, email) {
      const loginId = normalizeLoginId(email);
      if (!loginId) return false;
      const found = await accountRest(`unica_users?${emailFilter(loginId)}&select=id,password_hash,password_salt&limit=1`);
      const current = found.find((row) => passwordMatches(currentPassword, row.password_salt, row.password_hash));
      if (!current) return false;
      return this.setPasswordForUser(current.id, nextPassword);
    },
    async setPasswordForUser(userId, nextPassword) {
      const id = String(userId ?? '').trim();
      if (!id || !nextPassword) return false;
      const salt = randomBytes(16).toString('hex');
      const hash = hashPassword(nextPassword, salt);
      const rows = await accountRest(`unica_users?id=eq.${encodeURIComponent(id)}&select=password_hash,password_salt`, {
        method: 'PATCH',
        body: { password_hash: hash, password_salt: salt },
      });
      return passwordSaved(rows, nextPassword);
    },
    async setPasswordForEmail(email, nextPassword) {
      const loginId = normalizeLoginId(email);
      if (!loginId || !nextPassword) return false;
      const salt = randomBytes(16).toString('hex');
      const hash = hashPassword(nextPassword, salt);
      const rows = await accountRest(`unica_users?${emailFilter(loginId)}&select=password_hash,password_salt`, {
        method: 'PATCH',
        body: { password_hash: hash, password_salt: salt },
      });
      return passwordSaved(rows, nextPassword);
    },
    async ensurePassword(account, nextPassword) {
      const email = normalizeLoginId(account?.email);
      const id = String(account?.id ?? '').trim();
      const password = String(nextPassword ?? '');
      if (!password || (!email && !id)) return false;
      try {
        if (email && await this.setPasswordForEmail(email, password)) return true;
        if (id && await this.setPasswordForUser(id, password)) return true;
        if (!id || !email) return false;
        const salt = randomBytes(16).toString('hex');
        const inserted = await accountRest('unica_users?select=password_hash,password_salt', {
          method: 'POST',
          body: {
            id,
            email,
            name: String(account.name ?? ''),
            role: String(account.role ?? ''),
            department: String(account.department ?? ''),
            avatar: String(account.avatar ?? ''),
            password_hash: hashPassword(password, salt),
            password_salt: salt,
          },
        });
        if (passwordSaved(inserted, password)) return true;
      } catch {
        /* a conta pode já existir com outro id */
      }
      try {
        if (email && await this.setPasswordForEmail(email, password)) return true;
        return Boolean(id && await this.setPasswordForUser(id, password));
      } catch {
        return false;
      }
    },
    async createUser(account, password) {
      const id = String(account?.id ?? '').trim();
      const email = String(account?.email ?? '').trim().toLowerCase();
      if (!id || !email || !password) return { created: false, exists: false };
      const byEmail = await run(db.from('unica_users').select('id').eq('email', email).maybeSingle());
      if (byEmail.data) return { created: false, exists: true };
      const byId = await run(db.from('unica_users').select('id').eq('id', id).maybeSingle());
      if (byId.data) return { created: false, exists: true };
      const salt = randomBytes(16).toString('hex');
      if (!supabaseAvailable()) fail({ code: 'timeout' });
      let inserted;
      try {
        inserted = await withTimeout(db.from('unica_users').insert({
          id,
          email,
          name: String(account.name ?? ''),
          role: String(account.role ?? ''),
          department: String(account.department ?? ''),
          avatar: String(account.avatar ?? ''),
          password_hash: hashPassword(password, salt),
          password_salt: salt,
        }), supabaseTimeoutMs());
      } catch (error) {
        fail(error);
      }
      if (inserted.error?.code === '23505') return { created: false, exists: true };
      if (inserted.error) fail(inserted.error);
      noteSupabaseSuccess();
      return { created: true, exists: false };
    },
    async updateUser(account) {
      const id = String(account?.id ?? '').trim();
      const email = String(account?.email ?? '').trim().toLowerCase();
      if (!id || !email) return false;
      const clash = await run(db.from('unica_users').select('id').eq('email', email).maybeSingle());
      if (clash.data && clash.data.id !== id) return false;
      const saved = await run(db.from('unica_users').update({
        email,
        name: String(account.name ?? ''),
        role: String(account.role ?? ''),
        department: String(account.department ?? ''),
      }).eq('id', id).select('id').maybeSingle());
      return Boolean(saved.data);
    },
    async deleteUser(userId) {
      const id = String(userId ?? '').trim();
      if (!id) return false;
      await run(db.from('unica_users').delete().eq('id', id));
      return true;
    },
  };
}
