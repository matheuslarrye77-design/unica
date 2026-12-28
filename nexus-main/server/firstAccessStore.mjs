import { readDurableDocument, writeDurableDocument } from './durable.mjs';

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

export async function readFirstAccessPeople() {
  const remote = await readDurableDocument('first-access');
  if (!remote.ok) return {};
  return asPeople(remote.payload);
}

export async function saveFirstAccessPerson(_dir, userId, birthDate, email = '') {
  const id = String(userId ?? '').trim();
  const login = String(email ?? '').trim().toLowerCase();
  const date = String(birthDate ?? '').trim();
  if (!id || !date) return false;
  const current = await readDurableDocument('first-access');
  if (!current.ok) return false;
  const people = { ...asPeople(current.payload), [id]: { birthDate: date, onboarded: true } };
  if (login) people[login] = { birthDate: date, onboarded: true };
  return writeDurableDocument('first-access', { people });
}
