import fs from 'node:fs';
import path from 'node:path';
import { readDurableDocument, writeDurableDocument } from './durable.mjs';

function storeFile(dir) {
  return path.join(dir, 'first-access.json');
}

function asPeople(value) {
  if (!value || typeof value !== 'object') return {};
  const source = value.people && typeof value.people === 'object' ? value.people : value;
  const people = {};
  for (const [id, person] of Object.entries(source)) {
    if (!id || !person || typeof person !== 'object') continue;
    const birthDate = String(person.birthDate ?? '').trim();
    if (!person.onboarded && !birthDate) continue;
    people[id] = { birthDate, onboarded: true };
  }
  return people;
}

function readLocal(dir) {
  try {
    return asPeople(JSON.parse(fs.readFileSync(storeFile(dir), 'utf8')));
  } catch {
    return {};
  }
}

function writeLocal(dir, people) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(storeFile(dir), JSON.stringify({ people }, null, 2));
}

export function mergeFirstAccessPeople(people, done) {
  const next = { ...(people && typeof people === 'object' ? people : {}) };
  for (const [id, person] of Object.entries(done && typeof done === 'object' ? done : {})) {
    const current = next[id] && typeof next[id] === 'object' ? next[id] : {};
    next[id] = {
      ...current,
      birthDate: current.birthDate || person.birthDate,
      onboarded: true,
    };
  }
  return next;
}

export async function readFirstAccessPeople(dir) {
  const local = readLocal(dir);
  if (!process.env.VERCEL && !process.env.SUPABASE_URL) return local;
  const remote = await Promise.race([
    readDurableDocument('first-access'),
    new Promise((resolve) => {
      setTimeout(() => resolve({ ok: false, payload: null }), 1200);
    }),
  ]);
  const people = { ...asPeople(remote.ok ? remote.payload : null), ...local };
  if (remote.ok && remote.payload) writeLocal(dir, people);
  return people;
}

export async function saveFirstAccessPerson(dir, userId, birthDate, email = '') {
  const id = String(userId ?? '').trim();
  const login = String(email ?? '').trim().toLowerCase();
  const date = String(birthDate ?? '').trim();
  if (!id || !date) return false;
  const people = { ...readLocal(dir), [id]: { birthDate: date, onboarded: true } };
  if (login) people[login] = { birthDate: date, onboarded: true };
  writeLocal(dir, people);
  if (!process.env.VERCEL && !process.env.BLOB_READ_WRITE_TOKEN && !process.env.SUPABASE_URL) return true;
  try {
    await Promise.race([
      writeDurableDocument('first-access', { people }),
      new Promise((resolve) => {
        setTimeout(() => resolve(false), 1500);
      }),
    ]);
  } catch {
    console.error('[unica] document write', 'failed');
  }
  return true;
}
