import fs from 'node:fs';
import path from 'node:path';
import { sessionCookie, secureCookie } from './cookies.mjs';
import { normalizeLoginId, passwordMatches } from './credentials.mjs';
import { builtinAccounts } from './builtinAccounts.mjs';
import { ghostAccounts } from './ghostAccounts.mjs';
import { localPasswordMatches } from './localStore.mjs';
import { holdsPersonalPassword, passwordCookieMatches, passwordTokenMatches, readPasswordCookie, readPasswordToken } from './rememberedAccess.mjs';
import { signSession } from './signedSession.mjs';

const INITIAL_TEAM_PASSWORD = 'Senha123@';
const PREVIOUS_TEAM_PASSWORD = '12345';
const TEAM_PASSWORDS = [INITIAL_TEAM_PASSWORD, PREVIOUS_TEAM_PASSWORD];

const TEAM_FALLBACK = [
  ['tm-1', 'Alexandra Mitchell', 'Líder'],
  ['tm-2', 'Bruno Almeida', 'Supervisor'],
  ['tm-3', 'Camila Souza', 'Atendimento'],
  ['tm-4', 'Felipe Costa', 'Atendimento'],
  ['tm-5', 'Gabriela Lima', 'Atendimento'],
  ['tm-6', 'Lucas Pereira', 'Atendimento'],
  ['tm-7', 'Mariana Alves', 'Atendimento'],
  ['tm-8', 'Rafael Oliveira', 'Atendimento'],
  ['tm-9', 'Juliana Fernandes', 'Atendimento'],
  ['tm-10', 'Thiago Martins', 'Atendimento'],
  ['tm-11', 'Larissa Rocha', 'Atendimento'],
  ['tm-12', 'Gustavo Silva', 'Atendimento'],
  ['tm-13', 'Beatriz Nunes', 'Atendimento'],
  ['tm-14', 'Pedro Henrique', 'Atendimento'],
  ['tm-15', 'Isabela Costa', 'Atendimento'],
  ['tm-16', 'Rodrigo Alves', 'Atendimento'],
  ['tm-17', 'Fernanda Dias', 'Atendimento'],
].map(([id, name, role]) => ({
  id,
  name,
  role,
  department: 'Atendimento',
  avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(name)}`,
  email: `${name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, '.')}@company.com`,
}));

function publicUser(account) {
  return {
    id: String(account.id ?? ''),
    name: String(account.name ?? ''),
    role: String(account.role ?? ''),
    department: String(account.department ?? ''),
    avatar: String(account.avatar ?? ''),
    email: String(account.email ?? '').trim().toLowerCase(),
  };
}

function authFiles(dir) {
  return [...new Set([
    path.join(dir, 'auth.json'),
    path.resolve(process.cwd(), 'data', 'auth.json'),
  ])];
}

function rosterAccounts(dir) {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(dir, 'roster.json'), 'utf8'));
    return (Array.isArray(parsed.colleagues) ? parsed.colleagues : []).map(publicUser).filter((item) => item.id && item.email);
  } catch {
    return [];
  }
}

function findFallbackAccount(dir, loginId) {
  const lists = [TEAM_FALLBACK, rosterAccounts(dir), builtinAccounts, ghostAccounts];
  for (const list of lists) {
    const found = list.find((item) => String(item.email ?? '').toLowerCase() === loginId);
    if (found?.id) return publicUser(found);
  }
  for (const file of authFiles(dir)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      const colleague = (Array.isArray(parsed.colleagues) ? parsed.colleagues : [])
        .find((item) => String(item.email ?? '').toLowerCase() === loginId);
      if (colleague?.id) return publicUser(colleague);
    } catch {
      /* o arquivo local pode não existir nesta instância */
    }
  }
  return null;
}

function sharedPasswordMatches(file, password) {
  try {
    const auth = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Boolean(auth?.salt && auth?.passwordHash && passwordMatches(password, auth.salt, auth.passwordHash));
  } catch {
    return false;
  }
}

function localPersonalStored(dir, email) {
  return authFiles(dir).some((file) => {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      const record = parsed?.passwords?.[email];
      if (!record?.salt || !record?.hash) return false;
      return !TEAM_PASSWORDS.some((item) => passwordMatches(item, record.salt, record.hash));
    } catch {
      return false;
    }
  });
}

export function rememberedPersonalPassword(dir, email, cookieHeader, remember) {
  const login = String(email ?? '').trim().toLowerCase();
  if (!login) return false;
  if (holdsPersonalPassword(readPasswordCookie(cookieHeader), login, TEAM_PASSWORDS)) return true;
  if (holdsPersonalPassword(readPasswordToken(remember), login, TEAM_PASSWORDS)) return true;
  return localPersonalStored(dir, login);
}

function fallbackPasswordMatches(dir, email, password, cookieHeader, remember) {
  if (passwordCookieMatches(cookieHeader, email, password)) return true;
  if (passwordTokenMatches(remember, email, password)) return true;
  if (authFiles(dir).some((file) => localPasswordMatches(file, email, password) || sharedPasswordMatches(file, password))) return true;
  if (rememberedPersonalPassword(dir, email, cookieHeader, remember)) return false;
  return password === INITIAL_TEAM_PASSWORD || password === PREVIOUS_TEAM_PASSWORD;
}

function signedLogin(user) {
  const token = signSession(user);
  if (!token) return null;
  return {
    status: 200,
    body: { user },
    cookie: sessionCookie(token, { secure: secureCookie() }),
  };
}

export function accountForLogin(dir, email) {
  return findFallbackAccount(dir, normalizeLoginId(email));
}

export function signedAccountLogin(user) {
  return user ? signedLogin(user) : null;
}

export function rememberedPasswordLogin(dir, body, cookieHeader) {
  const loginId = normalizeLoginId(body?.email);
  const password = String(body?.password ?? '');
  const remember = String(body?.remember ?? '');
  if (!loginId || !password) return null;
  const user = findFallbackAccount(dir, loginId);
  if (!user) return null;
  if (!passwordCookieMatches(cookieHeader, user.email, password) && !passwordTokenMatches(remember, user.email, password)) return null;
  return signedLogin(user);
}

export function localPersonalLogin(dir, body) {
  const loginId = normalizeLoginId(body?.email);
  const password = String(body?.password ?? '');
  if (!loginId || !password) return null;
  const user = findFallbackAccount(dir, loginId);
  if (!user) return null;
  const local = authFiles(dir).some((file) => localPasswordMatches(file, user.email, password));
  if (!local) return null;
  return signedLogin(user);
}

export function fallbackLogin(dir, body, cookieHeader) {
  const loginId = normalizeLoginId(body?.email);
  const password = String(body?.password ?? '');
  const remember = String(body?.remember ?? '');
  if (!loginId || !password) return { status: 400, body: { error: 'fields' } };
  const user = findFallbackAccount(dir, loginId);
  if (!user || !fallbackPasswordMatches(dir, user.email, password, cookieHeader, remember)) return null;
  return signedLogin(user);
}
