import { randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import { hashPassword, passwordMatches } from './credentials.mjs';
import { readCookie, secureCookie } from './cookies.mjs';
import { serverSecretKey } from './supabaseStore.mjs';

export const ACCESS_COOKIE = 'unica_access';
export const PASSWORD_COOKIE = 'unica_pass';
export const REMEMBER_SECONDS = 60 * 60 * 24 * 365;

function secret(env = process.env) {
  return serverSecretKey(env);
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function signPayload(payload, env = process.env) {
  const key = secret(env);
  if (!key) return '';
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = createHmac('sha256', key).update(body).digest('base64url');
  return `v1.${body}.${sig}`;
}

function readPayload(token, env = process.env, now = Date.now()) {
  const value = String(token ?? '');
  if (!value.startsWith('v1.')) return null;
  const key = secret(env);
  if (!key) return null;
  const parts = value.split('.');
  if (parts.length !== 3) return null;
  const body = parts[1];
  const sig = parts[2];
  if (!body || !sig) return null;
  const expected = createHmac('sha256', key).update(body).digest('base64url');
  if (!safeEqual(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (parsed?.v !== 1 || !Number.isFinite(parsed.exp) || parsed.exp <= now) return null;
    return parsed;
  } catch {
    return null;
  }
}

function cookie(name, token, { secure = false, maxAge = REMEMBER_SECONDS } = {}) {
  const parts = [
    `${name}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function accessCookie(userId, birthDate, env = process.env, email = '') {
  const id = String(userId ?? '').trim();
  const date = String(birthDate ?? '').trim();
  const login = String(email ?? '').trim().toLowerCase();
  if (!id || !date) return '';
  const token = signPayload({
    v: 1,
    exp: Date.now() + REMEMBER_SECONDS * 1000,
    userId: id,
    email: login,
    birthDate: date,
  }, env);
  return token ? cookie(ACCESS_COOKIE, token, { secure: secureCookie() }) : '';
}

function passwordPayload(email, password, env = process.env) {
  const login = String(email ?? '').trim().toLowerCase();
  const value = String(password ?? '');
  if (!login || !value) return '';
  const salt = randomBytes(16).toString('hex');
  return signPayload({
    v: 1,
    exp: Date.now() + REMEMBER_SECONDS * 1000,
    email: login,
    salt,
    hash: hashPassword(value, salt),
    personal: true,
  }, env);
}

export function passwordCookie(email, password, env = process.env) {
  const token = passwordPayload(email, password, env);
  return token ? cookie(PASSWORD_COOKIE, token, { secure: secureCookie() }) : '';
}

export function passwordToken(email, password, env = process.env) {
  return passwordPayload(email, password, env);
}

export function readAccessCookie(cookieHeader, userId, env = process.env, email = '') {
  const parsed = readPayload(readCookie(cookieHeader, ACCESS_COOKIE), env);
  const id = String(userId ?? '').trim();
  const login = String(email ?? '').trim().toLowerCase();
  if (!parsed) return null;
  const sameUser = Boolean(id && parsed.userId === id);
  const sameEmail = Boolean(login && String(parsed.email ?? '').trim().toLowerCase() === login);
  if (!sameUser && !sameEmail) return null;
  const birthDate = String(parsed.birthDate ?? '').trim();
  if (!birthDate) return null;
  return { birthDate, onboarded: true };
}

export function readPasswordCookie(cookieHeader, env = process.env) {
  return readPayload(readCookie(cookieHeader, PASSWORD_COOKIE), env);
}

function sameEmail(left, right) {
  return String(left ?? '').trim().toLowerCase() === String(right ?? '').trim().toLowerCase();
}

export function passwordCookieMatches(cookieHeader, email, password, env = process.env) {
  const parsed = readPasswordCookie(cookieHeader, env);
  const login = String(email ?? '').trim().toLowerCase();
  if (!parsed || !login || !sameEmail(parsed.email, login)) return false;
  return passwordMatches(password, parsed.salt, parsed.hash);
}

export function readPasswordToken(token, env = process.env) {
  return readPayload(token, env);
}

export function passwordTokenMatches(token, email, password, env = process.env) {
  const parsed = readPasswordToken(token, env);
  const login = String(email ?? '').trim().toLowerCase();
  if (!parsed || !login || !sameEmail(parsed.email, login)) return false;
  return passwordMatches(password, parsed.salt, parsed.hash);
}

export function holdsPersonalPassword(record, email, teamPasswords = []) {
  const login = String(email ?? '').trim().toLowerCase();
  if (!record || !login || !sameEmail(record.email, login)) return false;
  if (record.personal) return true;
  return !teamPasswords.some((item) => passwordMatches(item, record.salt, record.hash));
}

export function keepPersonalPasswordCookie(cookieHeader, email, password, teamPasswords = []) {
  const parsed = readPasswordCookie(cookieHeader);
  const login = String(email ?? '').trim().toLowerCase();
  if (!holdsPersonalPassword(parsed, login, teamPasswords)) return false;
  if (passwordCookieMatches(cookieHeader, login, password)) return false;
  return teamPasswords.includes(String(password ?? ''));
}

export function refreshAccessCookie(cookieHeader, user, env = process.env) {
  const remembered = readAccessCookie(cookieHeader, user?.id, env, user?.email);
  if (!remembered) return '';
  return accessCookie(user?.id, remembered.birthDate, env, user?.email);
}
