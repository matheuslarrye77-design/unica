import { randomBytes } from 'node:crypto';
import { hashPassword, normalizeLoginId, passwordMatches } from './auth/credentials.mjs';
import { readDurableDocument, writeDurableDocument } from './durable.mjs';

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

export async function readPasswordRecords() {
  const remote = await readDurableDocument('account-passwords');
  if (!remote.ok) return {};
  return asPeople(remote.payload);
}

export async function readPasswordRecord(_dir, email) {
  const login = normalizeLoginId(email);
  if (!login) return null;
  const record = (await readPasswordRecords())[login];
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

export async function savePasswordRecord(_dir, email, password) {
  const login = normalizeLoginId(email);
  const next = String(password ?? '');
  if (!login || !next) return false;
  const current = await readDurableDocument('account-passwords');
  if (!current.ok) return false;
  const salt = randomBytes(16).toString('hex');
  const people = { ...asPeople(current.payload), [login]: { salt, hash: hashPassword(next, salt) } };
  return writeDurableDocument('account-passwords', { people });
}
