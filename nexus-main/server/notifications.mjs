import fs from 'node:fs';
import path from 'node:path';
import { commitDocument, readDocument } from './durable.mjs';

const PREFS = ['mencoes', 'comentarios', 'reacoes', 'respostas'];
const WINDOW_MS = 2000;
const KEEP = 400;

function fold(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function clip(value, max) {
  return String(value ?? '').slice(0, max);
}

function emptyStore() {
  return { items: [], pending: {} };
}

function fileOf(dir) {
  return path.join(dir, 'notifications.json');
}

function readLocal(dir) {
  try {
    const parsed = JSON.parse(fs.readFileSync(fileOf(dir), 'utf8'));
    return {
      items: Array.isArray(parsed.items) ? parsed.items : [],
      pending: parsed.pending && typeof parsed.pending === 'object' ? parsed.pending : {},
    };
  } catch {
    return emptyStore();
  }
}

function writeLocal(dir, store) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(fileOf(dir), JSON.stringify(store));
}

async function loadStore(dir) {
  const local = readLocal(dir);
  try {
    const remote = await readDocument('notifications');
    const payload = remote && typeof remote === 'object' && 'payload' in remote ? remote.payload : null;
    if (payload && typeof payload === 'object') {
      const items = Array.isArray(payload.items) ? payload.items : [];
      const pending = payload.pending && typeof payload.pending === 'object' ? payload.pending : {};
      const byId = new Map();
      for (const item of [...local.items, ...items]) {
        if (item && typeof item.id === 'string') byId.set(item.id, item);
      }
      return {
        items: [...byId.values()].sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt))).slice(0, KEEP * 8),
        pending: { ...pending, ...local.pending },
      };
    }
  } catch {
    /* o arquivo local segue valendo */
  }
  return local;
}

async function saveStore(dir, store) {
  const next = {
    items: (store.items ?? []).slice(0, KEEP * 8),
    pending: store.pending ?? {},
  };
  writeLocal(dir, next);
  try {
    await commitDocument('notifications', next);
  } catch {
    /* a cópia local já ficou gravada */
  }
  return next;
}

function readInstitution(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'institution.json'), 'utf8'));
  } catch {
    return { people: {} };
  }
}

export function wantsNotice(dir, userId, pref) {
  if (!PREFS.includes(pref)) return true;
  const people = readInstitution(dir).people;
  const saved = people && typeof people === 'object' ? people[userId]?.notifs : null;
  if (!saved || typeof saved !== 'object') return true;
  return saved[pref] !== false;
}

function mediaOf(media) {
  const list = Array.isArray(media) ? media : media ? [media] : [];
  if (list.some((item) => item && (item.kind === 'video' || item.type === 'video'))) return 'video';
  if (list.some((item) => item && ['image', 'gif', 'sticker', 'img'].includes(item.kind || item.type))) return 'foto';
  return '';
}

function previewOf(text, media) {
  const clean = clip(text, 140).trim();
  if (clean) return clean;
  const kind = mediaOf(media);
  if (kind === 'video') return 'Vídeo';
  if (kind === 'foto') return 'Foto';
  return '';
}

function newId() {
  return `n-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function personByName(people, name) {
  const needle = fold(name);
  if (!needle) return null;
  return people.find((person) => fold(person.name) === needle) ?? people.find((person) => fold(person.name).split(' ')[0] === needle) ?? null;
}

export function mentionedPeople(text, people, actorId) {
  const source = String(text ?? '');
  const found = [];
  const seen = new Set();
  const tokens = source.match(/@[^\s@]+(?:\s+[^\s@]+)?/g) ?? [];
  for (const token of tokens) {
    const label = token.slice(1).trim();
    const person = people.find((item) => fold(item.name) === fold(label))
      ?? people.find((item) => fold(item.name).startsWith(`${fold(label)} `) || fold(item.name).split(' ')[0] === fold(label));
    if (!person || person.id === actorId || seen.has(person.id)) continue;
    seen.add(person.id);
    found.push(person);
  }
  return found;
}

function pushItem(store, item) {
  store.items = [item, ...store.items.filter((entry) => entry.id !== item.id)].slice(0, KEEP * 8);
}

function flushPending(store, now = Date.now()) {
  const pending = store.pending ?? {};
  let changed = false;
  for (const [key, batch] of Object.entries(pending)) {
    if (!batch || typeof batch !== 'object') {
      delete pending[key];
      changed = true;
      continue;
    }
    const firstAt = Number(batch.firstAt) || 0;
    if (now - firstAt < WINDOW_MS) continue;
    const actors = Array.isArray(batch.actors) ? batch.actors : [];
    const count = Math.max(1, Number(batch.count) || actors.length || 1);
    const first = actors[0] ?? { id: '', name: 'Alguém', avatar: '' };
    const action = count === 1
      ? (batch.action || 'reagiu à sua publicação')
      : `${count} reações`;
    pushItem(store, {
      id: newId(),
      userId: batch.userId,
      pref: 'reacoes',
      kind: 'rea',
      actorId: first.id || '',
      actorName: count === 1 ? (first.name || 'Alguém') : (actors.length > 1 ? `${first.name} e mais ${count - 1}` : first.name || 'Alguém'),
      actorAvatar: first.avatar || '',
      action: count === 1 ? action : `reagiram: ${action}`,
      preview: count === 1 ? (batch.preview || '1 reação') : `${count} reações`,
      media: '',
      href: batch.href || '/',
      targetId: batch.targetId || '',
      createdAt: new Date(firstAt + WINDOW_MS).toISOString(),
      read: false,
    });
    delete pending[key];
    changed = true;
  }
  store.pending = pending;
  return changed;
}

export async function listNotifications(dir, userId) {
  const store = await loadStore(dir);
  const flushed = flushPending(store);
  if (flushed) await saveStore(dir, store);
  const items = store.items.filter((item) => item.userId === userId).slice(0, KEEP);
  return {
    items,
    unread: items.filter((item) => !item.read).length,
  };
}

export async function markNotifications(dir, userId, ids, all = false) {
  const store = await loadStore(dir);
  flushPending(store);
  const wanted = new Set((ids ?? []).map((id) => String(id)));
  store.items = store.items.map((item) => {
    if (item.userId !== userId) return item;
    if (all || wanted.has(item.id)) return { ...item, read: true };
    return item;
  });
  await saveStore(dir, store);
  return listNotifications(dir, userId);
}

export async function dropNotifications(dir, match) {
  const store = await loadStore(dir);
  const before = store.items.length;
  store.items = store.items.filter((item) => !match(item));
  if (store.pending) {
    for (const [key, batch] of Object.entries(store.pending)) {
      if (batch && match({ href: batch.href, targetId: batch.targetId, userId: batch.userId })) delete store.pending[key];
    }
  }
  if (store.items.length !== before) await saveStore(dir, store);
}

async function emit(dir, notice) {
  if (!notice?.userId || notice.userId === notice.actorId) return;
  if (notice.pref && !wantsNotice(dir, notice.userId, notice.pref)) return;
  const store = await loadStore(dir);
  flushPending(store);
  pushItem(store, {
    id: newId(),
    userId: notice.userId,
    pref: notice.pref || '',
    kind: notice.kind || 'com',
    actorId: notice.actorId || '',
    actorName: clip(notice.actorName, 80) || 'Alguém',
    actorAvatar: clip(notice.actorAvatar, 2000),
    action: clip(notice.action, 120),
    preview: clip(notice.preview, 160),
    media: notice.media === 'video' || notice.media === 'foto' ? notice.media : '',
    href: clip(notice.href, 240) || '/',
    targetId: clip(notice.targetId, 80),
    createdAt: new Date().toISOString(),
    read: false,
  });
  await saveStore(dir, store);
}

export async function notifyComment(dir, notice) {
  await emit(dir, { ...notice, pref: notice.pref || 'comentarios', kind: notice.kind || 'com' });
}

export async function notifyMention(dir, notice) {
  await emit(dir, { ...notice, pref: 'mencoes', kind: 'men' });
}

export async function notifySuggestion(dir, notice) {
  await emit(dir, { ...notice, pref: 'respostas', kind: 'sug' });
}

export async function queueReaction(dir, notice) {
  if (!notice?.userId || notice.userId === notice.actorId) return;
  if (!wantsNotice(dir, notice.userId, 'reacoes')) return;
  const store = await loadStore(dir);
  flushPending(store);
  const key = `${notice.userId}|${notice.targetId || notice.href || 'alvo'}`;
  const current = store.pending[key];
  const actor = { id: notice.actorId || '', name: notice.actorName || 'Alguém', avatar: notice.actorAvatar || '' };
  if (!current) {
    store.pending[key] = {
      userId: notice.userId,
      targetId: notice.targetId || '',
      href: notice.href || '/',
      action: notice.action || 'reagiu à sua publicação',
      preview: notice.preview || '',
      actors: [actor],
      count: 1,
      firstAt: Date.now(),
      lastAt: Date.now(),
    };
  } else {
    const actors = Array.isArray(current.actors) ? current.actors : [];
    if (!actors.some((item) => item.id && item.id === actor.id)) actors.push(actor);
    current.actors = actors.slice(0, 40);
    current.count = Math.max(1, Number(current.count) || 1) + 1;
    current.lastAt = Date.now();
    store.pending[key] = current;
  }
  await saveStore(dir, store);
}

export async function notifyMentionsInText(dir, { text, people, actor, href, targetId, preview, media }) {
  for (const person of mentionedPeople(text, people, actor.id)) {
    await notifyMention(dir, {
      userId: person.id,
      actorId: actor.id,
      actorName: actor.name,
      actorAvatar: actor.avatar,
      action: 'mencionou você',
      preview: previewOf(preview || text, media),
      media: mediaOf(media),
      href,
      targetId,
    });
  }
}

export function commentPreview(text, media) {
  return { preview: previewOf(text, media), media: mediaOf(media) };
}

export function findPersonByName(people, name) {
  return personByName(people, name);
}

export { WINDOW_MS, previewOf, mediaOf };
