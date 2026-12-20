import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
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
  console.error('[unica-auth] database', error?.code || 'unknown');
  throw new Error('unavailable');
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
      const { data, error } = await db
        .from('unica_users')
        .select('id, name, role, department, avatar, email, password_hash, password_salt')
        .eq('email', loginId)
        .maybeSingle();
      if (error) fail(error);
      if (!data) return null;
      return { user: publicUser(data), passwordSalt: data.password_salt, passwordHash: data.password_hash };
    },
    async createSession({ tokenHash, userId, expiresAt }) {
      const { error } = await db.from('unica_sessions').insert({
        token_hash: tokenHash,
        user_id: userId,
        expires_at: expiresAt,
      });
      if (error) fail(error);
    },
    async getSession(hash) {
      const session = await db
        .from('unica_sessions')
        .select('user_id, expires_at')
        .eq('token_hash', hash)
        .maybeSingle();
      if (session.error) fail(session.error);
      if (!session.data) return { status: 'missing' };
      if (Date.parse(session.data.expires_at) <= Date.now()) return { status: 'expired' };
      const user = await db
        .from('unica_users')
        .select('id, name, role, department, avatar, email')
        .eq('id', session.data.user_id)
        .maybeSingle();
      if (user.error) fail(user.error);
      if (!user.data) return { status: 'missing' };
      return { status: 'ok', user: publicUser(user.data) };
    },
    async deleteSession(hash) {
      const { error } = await db.from('unica_sessions').delete().eq('token_hash', hash);
      if (error) fail(error);
    },
    async updatePassword(currentPassword, nextPassword, email) {
      const loginId = normalizeLoginId(email);
      if (!loginId) return false;
      const found = await db.from('unica_users').select('id, password_hash, password_salt').eq('email', loginId).maybeSingle();
      if (found.error) fail(found.error);
      if (!found.data || !passwordMatches(currentPassword, found.data.password_salt, found.data.password_hash)) return false;
      const salt = randomBytes(16).toString('hex');
      const saved = await db.from('unica_users').update({
        password_hash: hashPassword(nextPassword, salt),
        password_salt: salt,
      }).eq('id', found.data.id);
      if (saved.error) fail(saved.error);
      return true;
    },
    async setPasswordForUser(userId, nextPassword) {
      const id = String(userId ?? '').trim();
      if (!id || !nextPassword) return false;
      const salt = randomBytes(16).toString('hex');
      const saved = await db.from('unica_users').update({
        password_hash: hashPassword(nextPassword, salt),
        password_salt: salt,
      }).eq('id', id).select('id').maybeSingle();
      if (saved.error) fail(saved.error);
      return Boolean(saved.data);
    },
    async createUser(account, password) {
      const id = String(account?.id ?? '').trim();
      const email = String(account?.email ?? '').trim().toLowerCase();
      if (!id || !email || !password) return { created: false, exists: false };
      const byEmail = await db.from('unica_users').select('id').eq('email', email).maybeSingle();
      if (byEmail.error) fail(byEmail.error);
      if (byEmail.data) return { created: false, exists: true };
      const byId = await db.from('unica_users').select('id').eq('id', id).maybeSingle();
      if (byId.error) fail(byId.error);
      if (byId.data) return { created: false, exists: true };
      const salt = randomBytes(16).toString('hex');
      const inserted = await db.from('unica_users').insert({
        id,
        email,
        name: String(account.name ?? ''),
        role: String(account.role ?? ''),
        department: String(account.department ?? ''),
        avatar: String(account.avatar ?? ''),
        password_hash: hashPassword(password, salt),
        password_salt: salt,
      });
      if (inserted.error?.code === '23505') return { created: false, exists: true };
      if (inserted.error) fail(inserted.error);
      return { created: true, exists: false };
    },
    async updateUser(account) {
      const id = String(account?.id ?? '').trim();
      const email = String(account?.email ?? '').trim().toLowerCase();
      if (!id || !email) return false;
      const clash = await db.from('unica_users').select('id').eq('email', email).maybeSingle();
      if (clash.error) fail(clash.error);
      if (clash.data && clash.data.id !== id) return false;
      const saved = await db.from('unica_users').update({
        email,
        name: String(account.name ?? ''),
        role: String(account.role ?? ''),
        department: String(account.department ?? ''),
      }).eq('id', id).select('id').maybeSingle();
      if (saved.error) fail(saved.error);
      return Boolean(saved.data);
    },
    async deleteUser(userId) {
      const id = String(userId ?? '').trim();
      if (!id) return false;
      const removed = await db.from('unica_users').delete().eq('id', id);
      if (removed.error) fail(removed.error);
      return true;
    },
  };
}
