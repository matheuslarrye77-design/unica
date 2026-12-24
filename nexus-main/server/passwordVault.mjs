import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword, normalizeLoginId, passwordMatches } from './auth/credentials.mjs';
import { readDurableDocument, writeDurableDocument } from './durable.mjs';

function storeFile(dir) {
  return path.join(dir, 'account-passwords.json');
}

function asPeople(value) {
  if (!value || typeof value !== 'object') return {};
  const source = value.people && typeof value.people === 'object' ? value.people : value;
  const people = {};
  for (const [email, record] of Object.entries(source)) {
    const login = normalizeLoginId(email);
    const salt = String(record?.salt ?? '').trim();
    const hash = String(record?.hash ?? '').trim();
    if (!login || !salt || !hash) continue;
    people[login] = { salt, hash };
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

export async function readPasswordRecords(dir) {
  const local = readLocal(dir);
  if (!process.env.VERCEL && !process.env.SUPABASE_URL) return local;
  const remote = await Promise.race([
    readDurableDocument('account-passwords'),
    new Promise((resolve) => {
      setTimeout(() => resolve({ ok: false, payload: null }), 1500);
    }),
  ]);
  const people = { ...asPeople(remote.ok ? remote.payload : null), ...local };
  if (remote.ok && remote.payload) writeLocal(dir, people);
  return people;
}

export async function readPasswordRecord(dir, email) {
  const login = normalizeLoginId(email);
  if (!login) return null;
  const record = (await readPasswordRecords(dir))[login];
  if (!record?.salt || !record?.hash) return null;
  return record;
}

export async function hasPasswordRecord(dir, email) {
  return Boolean(await readPasswordRecord(dir, email));
}

export async function passwordRecordMatches(dir, email, password) {
  const record = await readPasswordRecord(dir, email);
  if (!record) return false;
  return passwordMatches(password, record.salt, record.hash);
}

export async function savePasswordRecord(dir, email, password) {
  const login = normalizeLoginId(email);
  const next = String(password ?? '');
  if (!dir || !login || !next) return false;
  const salt = randomBytes(16).toString('hex');
  const people = { ...(await readPasswordRecords(dir)), [login]: { salt, hash: hashPassword(next, salt) } };
  writeLocal(dir, people);
  if (!process.env.VERCEL && !process.env.BLOB_READ_WRITE_TOKEN && !process.env.SUPABASE_URL) return true;
  try {
    await Promise.race([
      writeDurableDocument('account-passwords', { people }),
      new Promise((resolve) => {
        setTimeout(() => resolve(false), 1500);
      }),
    ]);
  } catch {
    console.error('[unica] document write', 'failed');
  }
  return true;
}
