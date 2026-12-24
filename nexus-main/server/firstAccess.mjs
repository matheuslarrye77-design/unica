import fs from 'node:fs';
import path from 'node:path';
import { accessCookie, passwordCookie, passwordToken, readAccessCookie } from './auth/rememberedAccess.mjs';

export function passwordRules(password) {
  const value = String(password ?? '');
  return {
    up: /[A-ZÀ-Ý]/.test(value),
    len: value.length >= 8,
    num: /\d/.test(value),
  };
}

export function passwordOk(password) {
  const value = String(password ?? '');
  const rules = passwordRules(value);
  return rules.up && rules.len && rules.num && value.length <= 72;
}

export function validBirthDate(value, now = new Date()) {
  const birthDate = String(value ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return '';
  const year = Number(birthDate.slice(0, 4));
  const month = Number(birthDate.slice(5, 7));
  const day = Number(birthDate.slice(8, 10));
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return '';
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (date > today) return '';
  if (year < today.getFullYear() - 100 || year > today.getFullYear()) return '';
  return birthDate;
}

export function personNeedsFirstAccess(person) {
  if (person?.onboarded) return false;
  if (person?.birthDate) return false;
  return true;
}

function institutionFile(dir) {
  return path.join(dir, 'institution.json');
}

function loadInstitution(dir) {
  try {
    const parsed = JSON.parse(fs.readFileSync(institutionFile(dir), 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function readFirstAccess(dir, userId, done, email = '') {
  const store = loadInstitution(dir);
  const login = String(email ?? '').trim().toLowerCase();
  const person = store.people?.[userId] || (login ? store.people?.[login] : null);
  const record = done?.[userId] || (login ? done?.[login] : null);
  const birthDate = record?.birthDate || person?.birthDate || '';
  const completed = Boolean(record?.onboarded || person?.onboarded || birthDate);
  return {
    needed: !completed,
    birthDate,
  };
}

export function saveFirstAccess(dir, userId, birthDate) {
  const store = loadInstitution(dir);
  store.people = store.people && typeof store.people === 'object' ? store.people : {};
  store.people[userId] = { ...(store.people[userId] ?? {}), birthDate, onboarded: true };
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(institutionFile(dir), JSON.stringify(store, null, 2));
  return store.people;
}

function send(res, status, body, cookies) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (Array.isArray(cookies) && cookies.length) res.setHeader('Set-Cookie', cookies);
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 20_000) {
        reject(new Error('payload'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export async function respondFirstAccess(req, res, { dir, user, setPassword, persist, readDone, writeDone }) {
  if (!user) return send(res, 401, { error: 'unauthorized' });
  const remembered = readAccessCookie(req.headers?.cookie, user.id, process.env, user.email);
  if (req.method === 'GET' && remembered) {
    return send(res, 200, { needed: false, birthDate: remembered.birthDate }, [accessCookie(user.id, remembered.birthDate, process.env, user.email)].filter(Boolean));
  }
  if (req.method === 'GET') {
    const done = typeof readDone === 'function' ? await readDone(dir) : {};
    if (remembered) done[user.id] = remembered;
    const current = readFirstAccess(dir, user.id, done, user.email);
    const cookies = !current.needed && current.birthDate ? [accessCookie(user.id, current.birthDate, process.env, user.email)].filter(Boolean) : undefined;
    return send(res, 200, current, cookies);
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });

  const done = remembered ? { [user.id]: remembered } : {};
  const current = readFirstAccess(dir, user.id, done, user.email);
  if (!current.needed) return send(res, 200, { ok: true, needed: false, birthDate: current.birthDate });

  let body = {};
  try {
    body = JSON.parse((await readBody(req)) || '{}');
  } catch {
    return send(res, 400, { error: 'fields' });
  }

  const password = String(body.password ?? '');
  const birthDate = validBirthDate(body.birthDate);
  if (!passwordOk(password)) return send(res, 400, { error: 'password' });
  if (!birthDate) return send(res, 400, { error: 'birthDate' });

  try {
    const saved = await setPassword(user, password);
    if (!saved) return send(res, 503, { error: 'unavailable' });
    saveFirstAccess(dir, user.id, birthDate);
    if (typeof writeDone === 'function') {
      try {
        await Promise.race([
          writeDone(dir, user.id, birthDate, user.email),
          new Promise((resolve) => {
            setTimeout(resolve, 1500);
          }),
        ]);
      } catch {
        console.error('[unica] first access write', 'failed');
      }
    }
    if (typeof persist === 'function') {
      try {
        await Promise.race([
          persist(dir),
          new Promise((resolve) => {
            setTimeout(resolve, 1500);
          }),
        ]);
      } catch {
        console.error('[unica] first access write', 'failed');
      }
    }
    return send(res, 200, { ok: true, needed: false, birthDate, remember: passwordToken(user.email ?? '', password) }, [
      accessCookie(user.id, birthDate, process.env, user.email),
      passwordCookie(user.email ?? '', password),
    ].filter(Boolean));
  } catch {
    return send(res, 503, { error: 'unavailable' });
  }
}
