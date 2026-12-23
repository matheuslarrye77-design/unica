import { createHmac, timingSafeEqual } from 'node:crypto';
import { SESSION_SECONDS } from './cookies.mjs';
import { serverSecretKey } from './supabaseStore.mjs';

function secret(env = process.env) {
  return serverSecretKey(env);
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function publicUser(user) {
  if (!user || typeof user !== 'object') return null;
  const id = String(user.id ?? '').trim();
  const email = String(user.email ?? '').trim().toLowerCase();
  if (!id || !email) return null;
  return {
    id,
    name: String(user.name ?? ''),
    role: String(user.role ?? ''),
    department: String(user.department ?? ''),
    avatar: String(user.avatar ?? ''),
    email,
  };
}

export function signSession(user, env = process.env, now = Date.now()) {
  const key = secret(env);
  const account = publicUser(user);
  if (!key || !account) return '';
  const payload = Buffer.from(JSON.stringify({
    v: 1,
    exp: now + SESSION_SECONDS * 1000,
    user: account,
  })).toString('base64url');
  const sig = createHmac('sha256', key).update(payload).digest('base64url');
  return `v1.${payload}.${sig}`;
}

export function readSignedSession(token, env = process.env, now = Date.now()) {
  const value = String(token ?? '');
  if (!value.startsWith('v1.')) return null;
  const key = secret(env);
  if (!key) return null;
  const parts = value.split('.');
  if (parts.length !== 3) return null;
  const payload = parts[1];
  const sig = parts[2];
  if (!payload || !sig) return null;
  const expected = createHmac('sha256', key).update(payload).digest('base64url');
  if (!safeEqual(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    const user = publicUser(parsed?.user);
    if (!user || parsed?.v !== 1) return null;
    if (!Number.isFinite(parsed.exp) || parsed.exp <= now) return { status: 'expired' };
    return { status: 'ok', user };
  } catch {
    return null;
  }
}
