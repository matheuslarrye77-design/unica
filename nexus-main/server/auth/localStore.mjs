import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { readCookie, SESSION_COOKIE } from './cookies.mjs';
import { hashPassword, passwordMatches, tokenHash } from './credentials.mjs';

function emptyStore() {
  return { salt: '', passwordHash: '', sessions: {}, sessionExpiry: {}, favorites: {}, colleagues: [], passwords: {} };
}

function readAuth(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      ...emptyStore(),
      ...parsed,
      sessions: parsed.sessions ?? {},
      sessionExpiry: parsed.sessionExpiry ?? {},
      favorites: parsed.favorites ?? {},
      colleagues: Array.isArray(parsed.colleagues) ? parsed.colleagues : [],
      passwords: parsed.passwords && typeof parsed.passwords === 'object' ? parsed.passwords : {},
    };
  } catch {
    return emptyStore();
  }
}

function writeAuth(file, auth) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(auth, null, 2));
}

function publicUser(account) {
  return {
    id: account.id,
    name: account.name,
    role: account.role,
    department: account.department ?? '',
    avatar: account.avatar ?? '',
    email: account.email,
  };
}

function findAccount(auth, accounts, loginId) {
  return accounts.find((item) => item.email.toLowerCase() === loginId)
    ?? auth.colleagues.find((item) => String(item.email ?? '').toLowerCase() === loginId)
    ?? null;
}

export function createLocalStore(file, accounts) {
  return {
    async findCredential(loginId) {
      const auth = readAuth(file);
      const account = findAccount(auth, accounts, loginId);
      if (!account) return null;
      const personal = auth.passwords?.[String(account.email ?? '').toLowerCase()];
      if (personal?.salt && personal?.hash) {
        return { user: publicUser(account), passwordSalt: personal.salt, passwordHash: personal.hash };
      }
      if (!auth.salt || !auth.passwordHash) return null;
      return { user: publicUser(account), passwordSalt: auth.salt, passwordHash: auth.passwordHash };
    },
    async createSession({ tokenHash: hash, userId, expiresAt }) {
      const auth = readAuth(file);
      auth.sessions[hash] = userId;
      auth.sessionExpiry[hash] = expiresAt;
      writeAuth(file, auth);
    },
    async getSession(hash) {
      const auth = readAuth(file);
      const userId = auth.sessions[hash];
      if (!userId) return { status: 'missing' };
      const expiresAt = auth.sessionExpiry[hash];
      if (expiresAt && Date.parse(expiresAt) <= Date.now()) return { status: 'expired' };
      const account = accounts.find((item) => item.id === userId)
        ?? auth.colleagues.find((item) => item.id === userId);
      if (!account) return { status: 'missing' };
      return { status: 'ok', user: publicUser(account) };
    },
    async deleteSession(hash) {
      const auth = readAuth(file);
      delete auth.sessions[hash];
      delete auth.sessionExpiry[hash];
      writeAuth(file, auth);
    },
    async deleteSessionsForUser(userId) {
      const id = String(userId ?? '').trim();
      if (!id) return;
      const auth = readAuth(file);
      for (const [hash, owner] of Object.entries(auth.sessions)) {
        if (owner !== id) continue;
        delete auth.sessions[hash];
        delete auth.sessionExpiry[hash];
      }
      writeAuth(file, auth);
    },
    async updatePassword(currentPassword, nextPassword) {
      const auth = readAuth(file);
      const passwords = auth.passwords ?? {};
      const personalKey = Object.keys(passwords).find((email) => passwordMatches(currentPassword, passwords[email]?.salt, passwords[email]?.hash));
      const salt = randomBytes(16).toString('hex');
      if (personalKey) {
        passwords[personalKey] = { salt, hash: hashPassword(nextPassword, salt), mustChange: false };
        auth.passwords = passwords;
        writeAuth(file, auth);
        return true;
      }
      if (!auth.salt || !auth.passwordHash || !passwordMatches(currentPassword, auth.salt, auth.passwordHash)) return false;
      auth.salt = salt;
      auth.passwordHash = hashPassword(nextPassword, salt);
      writeAuth(file, auth);
      return true;
    },
  };
}

export function hasLocalPassword(file, email) {
  const key = String(email ?? '').trim().toLowerCase();
  if (!key) return false;
  const personal = readAuth(file).passwords?.[key];
  return Boolean(personal?.salt && personal?.hash);
}

export function localPasswordMatches(file, email, password) {
  const key = String(email ?? '').trim().toLowerCase();
  if (!key) return false;
  const personal = readAuth(file).passwords?.[key];
  return Boolean(personal?.salt && personal?.hash && passwordMatches(password, personal.salt, personal.hash));
}

export function setLocalPassword(file, email, nextPassword) {
  const key = String(email ?? '').trim().toLowerCase();
  if (!key || !nextPassword) return false;
  const auth = readAuth(file);
  const salt = randomBytes(16).toString('hex');
  auth.passwords = auth.passwords ?? {};
  auth.passwords[key] = { salt, hash: hashPassword(nextPassword, salt), mustChange: false };
  writeAuth(file, auth);
  return true;
}

export function localUserFromRequest(req, file, accounts) {
  const token = readCookie(req.headers?.cookie, SESSION_COOKIE);
  if (!token) return null;
  const auth = readAuth(file);
  const hash = tokenHash(token);
  const userId = auth.sessions[hash];
  if (!userId) return null;
  const expiresAt = auth.sessionExpiry[hash];
  if (expiresAt && Date.parse(expiresAt) <= Date.now()) return null;
  const account = accounts.find((item) => item.id === userId)
    ?? auth.colleagues.find((item) => item.id === userId);
  return account ? publicUser(account) : null;
}
