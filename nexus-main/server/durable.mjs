import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { serverSecretKey, supabaseConfigError } from './auth/supabaseStore.mjs';
import { ipv4Fetch } from './net.mjs';
import { blobAvailable, blobTimeoutMs, noteBlobFailure, noteBlobSuccess, noteSupabaseFailure, noteSupabaseSuccess, supabaseAvailable, supabaseTimeoutMs, withTimeout } from './remoteGate.mjs';

const FILES = [
  ['institution', 'institution.json'],
  ['celebrations', 'celebrations.json'],
  ['events', 'events.json'],
  ['journal', 'journal.json'],
  ['feedbacks', 'feedbacks.json'],
  ['birthday-cards', 'birthday-cards.json'],
  ['roster', 'roster.json'],
  ['profile-photos', 'profile-photos.json'],
  ['recognition', 'recognition.json'],
  ['recognition-likes', 'recognition-likes.json'],
  ['library', 'library.json'],
  ['activities', 'activities.json'],
  ['notifications', 'notifications.json'],
];

const MEMORY = new Map();
let lastStampMs = 0;

function nextStamp() {
  const now = Date.now();
  lastStampMs = now > lastStampMs ? now : lastStampMs + 1;
  return new Date(lastStampMs).toISOString();
}
const COLLECTION_KEYS = ['posts', 'items', 'articles', 'documents', 'activities', 'messages', 'events', 'colleagues', 'feedback', 'reposts'];

function useMemoryStore() {
  return process.env.UNICA_MEMORY_STORE === '1' || process.argv.includes('--test');
}

function storeForcedFailure() {
  return process.env.UNICA_STORE_FAIL === '1';
}

function collectionIds(payload) {
  if (!payload || typeof payload !== 'object') return [];
  const ids = [];
  for (const key of COLLECTION_KEYS) {
    if (!Array.isArray(payload[key])) continue;
    for (const item of payload[key]) {
      const id = item && typeof item === 'object' ? String(item.id ?? '') : '';
      if (id) ids.push(`${key}:${id}`);
    }
  }
  return ids;
}

function deletedSet(payload) {
  const ids = [
    ...(Array.isArray(payload?.deletedIds) ? payload.deletedIds : []),
    ...(Array.isArray(payload?.deletedFeedbackIds) ? payload.deletedFeedbackIds : []),
    ...(Array.isArray(payload?.deletedRepostIds) ? payload.deletedRepostIds : []),
  ];
  return new Set(ids.map((id) => String(id)));
}

export function refusesIncompleteOverwrite(current, next) {
  if (!current || typeof current !== 'object') return false;
  const currentIds = collectionIds(current);
  const nextIds = new Set(collectionIds(next));
  const deleted = deletedSet(next);
  if (currentIds.length) {
    const missing = currentIds.filter((entry) => {
      const id = entry.slice(entry.indexOf(':') + 1);
      return !nextIds.has(entry) && !deleted.has(id);
    });
    if (missing.length) return true;
  }
  const currentPeople = current.people && typeof current.people === 'object' ? Object.keys(current.people) : [];
  const nextPeople = next?.people && typeof next.people === 'object' ? Object.keys(next.people) : [];
  if (currentPeople.length && nextPeople.length === 0) return true;
  return false;
}

function blobToken() {
  return String(process.env.BLOB_READ_WRITE_TOKEN || '').trim();
}

function storeIdFromToken(token) {
  if (!token.startsWith('eyJ')) {
    const parts = token.split('_');
    if (parts.length >= 4 && parts[3]) return parts[3].replace(/^store_/, '');
  }
  const segment = token.split('.')[1];
  if (!segment) return '';
  try {
    const payload = JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
    return String(payload.storeId || payload.store_id || '').replace(/^store_/, '');
  } catch {
    return '';
  }
}

function blobHeaders(token, storeId, extra = {}) {
  return {
    authorization: `Bearer ${token}`,
    'x-api-version': '13',
    'x-vercel-blob-store-id': storeId,
    ...extra,
  };
}

function activeStoreId() {
  return String(process.env.BLOB_STORE_ID || '').trim().replace(/^store_/, '') || storeIdFromToken(blobToken());
}

async function fetchBlob(pathname, range) {
  const token = blobToken();
  const storeId = activeStoreId();
  if (!token || !storeId) return { ok: false, status: 0, bytes: null, type: '', size: 0 };
  if (!blobAvailable()) return { ok: false, status: 403, bytes: null, type: '', size: 0 };
  try {
    const response = await fetch(`https://${storeId}.private.blob.vercel-storage.com/${pathname}`, {
      headers: blobHeaders(token, storeId, range ? { Range: range } : {}),
      signal: AbortSignal.timeout(blobTimeoutMs()),
    });
    if (response.status === 404) return { ok: true, status: 404, bytes: null, type: '', size: 0 };
    if (!response.ok) {
      console.error('[unica] document read', response.status);
      noteBlobFailure(String(response.status));
      return { ok: false, status: response.status, bytes: null, type: '', size: 0 };
    }
    noteBlobSuccess();
    const bytes = Buffer.from(await response.arrayBuffer());
    const total = /\/(\d+)\s*$/.exec(response.headers.get('content-range') || '');
    return {
      ok: true,
      status: response.status,
      bytes,
      type: response.headers.get('content-type') || '',
      size: total ? Number(total[1]) : Number(response.headers.get('content-length') || bytes.length),
    };
  } catch (error) {
    const kind = error?.name === 'TimeoutError' || error?.code === 'timeout' ? 'timeout' : 'network';
    console.error('[unica] document read', kind);
    noteBlobFailure(kind);
    return { ok: false, status: 0, bytes: null, type: '' };
  }
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function timeOf(item) {
  const value = Date.parse(item?.updatedAt || '');
  return Number.isNaN(value) ? 0 : value;
}

function richness(post) {
  const comments = Array.isArray(post?.comments) ? post.comments.length : 0;
  const reactions = Array.isArray(post?.reactions) ? post.reactions.length : 0;
  return comments * 100 + reactions * 10 + (Number(post?.shares) || 0);
}

function mergeComments(left, right) {
  const byId = new Map();
  for (const comment of [...(Array.isArray(right) ? right : []), ...(Array.isArray(left) ? left : [])]) {
    if (!comment?.id) continue;
    const previous = byId.get(comment.id);
    if (!previous) {
      byId.set(comment.id, comment);
      continue;
    }
    const previousTime = timeOf(previous);
    const nextTime = timeOf(comment);
    const chosen = nextTime !== previousTime ? (nextTime > previousTime ? comment : previous) : ((comment.likes || 0) >= (previous.likes || 0) ? comment : previous);
    byId.set(comment.id, {
      ...previous,
      ...chosen,
      replies: mergeComments(previous.replies, comment.replies),
    });
  }
  return [...byId.values()];
}

function mergeReactions(left, right) {
  const byKey = new Map();
  for (const reaction of [...(Array.isArray(right) ? right : []), ...(Array.isArray(left) ? left : [])]) {
    if (!reaction?.userId) continue;
    byKey.set(`${reaction.userId}:${reaction.kind || 'like'}`, reaction);
  }
  return [...byKey.values()];
}

function mergeVoteMap(chosen, other) {
  if (chosen && typeof chosen === 'object') return chosen;
  if (other && typeof other === 'object') return other;
  return chosen ?? other;
}

function mergeVoteSets(chosen, other) {
  if (chosen && typeof chosen === 'object') return chosen;
  if (other && typeof other === 'object') return other;
  return chosen ?? other;
}

function recountPoll(poll, votes, voteSets) {
  if (!Array.isArray(poll)) return poll;
  return poll.map((option) => {
    if (!option?.id) return option;
    const counted = new Set();
    for (const [userId, optionId] of Object.entries(votes && typeof votes === 'object' ? votes : {})) {
      if (optionId === option.id) counted.add(userId);
    }
    for (const [userId, picked] of Object.entries(voteSets && typeof voteSets === 'object' ? voteSets : {})) {
      if (Array.isArray(picked) && picked.includes(option.id)) counted.add(userId);
    }
    return { ...option, votes: Math.max(counted.size, Number(option.votes) || 0) };
  });
}

function preferPost(local, remote) {
  const localTime = timeOf(local);
  const remoteTime = timeOf(remote);
  const chosen = localTime !== remoteTime ? (localTime > remoteTime ? local : remote) : (richness(local) >= richness(remote) ? local : remote);
  const other = chosen === local ? remote : local;
  const comments = mergeComments(chosen?.comments, other?.comments);
  const reactions = mergeReactions(chosen?.reactions, other?.reactions);
  const votes = mergeVoteMap(chosen?.votes, other?.votes);
  const voteSets = mergeVoteSets(chosen?.voteSets, other?.voteSets);
  const poll = recountPoll(chosen?.poll ?? other?.poll, votes, voteSets);
  return {
    ...other,
    ...chosen,
    comments,
    reactions,
    votes,
    voteSets,
    poll,
    likes: Math.max(Number(chosen?.likes) || 0, Number(other?.likes) || 0, reactions.length),
  };
}

export function mergeFeed(local, remote) {
  const current = local && typeof local === 'object' ? local : {};
  const base = remote && typeof remote === 'object' ? remote : {};
  const deleted = new Set([...(base.deletedIds || []), ...(current.deletedIds || [])]);
  const deletedReposts = new Set([...(base.deletedRepostIds || []), ...(current.deletedRepostIds || [])]);
  const remoteIds = new Set((base.posts || []).filter((post) => post?.id).map((post) => post.id));
  const localById = new Map((current.posts || []).filter((post) => post?.id).map((post) => [post.id, post]));
  const fresh = (current.posts || []).filter((post) => post?.id && !remoteIds.has(post.id) && !deleted.has(post.id));
  const rest = (base.posts || []).filter((post) => post?.id && !deleted.has(post.id)).map((post) => {
    const newer = localById.get(post.id);
    return newer ? preferPost(newer, post) : post;
  });
  const remoteRepostIds = new Set((base.reposts || []).filter((item) => item?.id).map((item) => item.id));
  const freshReposts = (current.reposts || []).filter((item) => item?.id && !remoteRepostIds.has(item.id) && !deletedReposts.has(item.id));
  const restReposts = (base.reposts || []).filter((item) => item?.id && !deletedReposts.has(item.id));
  const saved = { ...(base.saved || {}) };
  for (const [userId, ids] of Object.entries(current.saved || {})) saved[userId] = ids;
  return {
    posts: [...fresh, ...rest],
    reposts: [...freshReposts, ...restReposts],
    saved,
    deletedIds: [...deleted],
    deletedRepostIds: [...deletedReposts],
  };
}

function supabaseClient() {
  return createClient(process.env.SUPABASE_URL, serverSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: ipv4Fetch },
  });
}

async function readSupabaseDocument(id, { force = false } = {}) {
  if (storeForcedFailure()) return { ok: false, payload: null, version: '' };
  if (useMemoryStore()) {
    const row = MEMORY.get(id);
    return { ok: true, payload: row?.payload ?? null, version: row?.updated_at ?? '' };
  }
  if (!process.env.SUPABASE_URL || !serverSecretKey()) return { ok: false, payload: null, version: '' };
  try {
    const { data, error } = await withTimeout(
      supabaseClient().from('unica_documents').select('payload, updated_at').eq('id', id).maybeSingle(),
      force ? 12000 : supabaseTimeoutMs(),
    );
    if (error) {
      const code = error.code || 'unknown';
      console.error('[unica] document read', code);
      noteSupabaseFailure(code);
      return { ok: false, payload: null, version: '' };
    }
    noteSupabaseSuccess();
    return { ok: true, payload: data?.payload ?? null, version: data?.updated_at ?? '' };
  } catch (error) {
    const code = error?.code === 'timeout' ? 'timeout' : 'network';
    console.error('[unica] document read', code);
    noteSupabaseFailure(code);
    return { ok: false, payload: null, version: '' };
  }
}

function mergeInstitution(supabasePayload, blobPayload) {
  const remote = supabasePayload && typeof supabasePayload === 'object' ? supabasePayload : null;
  const blob = blobPayload && typeof blobPayload === 'object' ? blobPayload : null;
  if (!blob && !remote) return null;
  if (!remote) return blob;
  if (!blob) return remote;
  const people = { ...(blob.people && typeof blob.people === 'object' ? blob.people : {}) };
  for (const [id, person] of Object.entries(remote.people && typeof remote.people === 'object' ? remote.people : {})) {
    const current = people[id] && typeof people[id] === 'object' ? people[id] : {};
    const next = person && typeof person === 'object' ? person : {};
    people[id] = {
      ...current,
      ...next,
      ramal: next.ramal || current.ramal,
      birthDate: next.birthDate || current.birthDate,
      onboarded: Boolean(next.onboarded || current.onboarded),
      subsetor: next.subsetor || current.subsetor,
      notifs: next.notifs || current.notifs,
    };
  }
  const deletedFeedbackIds = [...new Set([
    ...(Array.isArray(blob.deletedFeedbackIds) ? blob.deletedFeedbackIds : []),
    ...(Array.isArray(remote.deletedFeedbackIds) ? remote.deletedFeedbackIds : []),
  ])];
  const blocked = new Set(deletedFeedbackIds);
  const feedbackById = new Map();
  for (const item of [...(Array.isArray(blob.feedback) ? blob.feedback : []), ...(Array.isArray(remote.feedback) ? remote.feedback : [])]) {
    if (!item?.id || blocked.has(item.id)) continue;
    feedbackById.set(item.id, item);
  }
  return { ...blob, ...remote, people, settings: remote.settings || blob.settings, feedback: [...feedbackById.values()], deletedFeedbackIds, suggestionsSeeded: Boolean(remote.suggestionsSeeded || blob.suggestionsSeeded) };
}

function idList(value) {
  return Array.isArray(value) ? value.filter((id) => typeof id === 'string' && id.length > 0) : [];
}

function mergeById(left, right, blocked) {
  const byId = new Map();
  for (const item of [...(Array.isArray(right) ? right : []), ...(Array.isArray(left) ? left : [])]) {
    if (!item?.id || blocked.has(item.id)) continue;
    const previous = byId.get(item.id);
    if (!previous) {
      byId.set(item.id, item);
      continue;
    }
    byId.set(item.id, timeOf(item) >= timeOf(previous) ? { ...previous, ...item } : { ...item, ...previous });
  }
  return [...byId.values()];
}

export function mergeLibrary(supabasePayload, blobPayload) {
  const remote = supabasePayload && typeof supabasePayload === 'object' ? supabasePayload : null;
  const blob = blobPayload && typeof blobPayload === 'object' ? blobPayload : null;
  if (!blob && !remote) return null;
  if (!remote) return blob;
  if (!blob) return remote;
  const deletedIds = [...new Set([...idList(blob.deletedIds), ...idList(remote.deletedIds)])];
  const documents = mergeById(remote.documents, blob.documents, new Set(deletedIds));
  return {
    ...blob,
    ...remote,
    documents,
    deletedIds,
    initialized: Boolean(remote.initialized || blob.initialized || documents.length || deletedIds.length),
  };
}

export function mergeEvents(supabasePayload, blobPayload) {
  const remote = supabasePayload && typeof supabasePayload === 'object' ? supabasePayload : null;
  const blob = blobPayload && typeof blobPayload === 'object' ? blobPayload : null;
  if (!blob && !remote) return null;
  if (!remote) return blob;
  if (!blob) return remote;
  const deletedIds = [...new Set([...idList(blob.deletedIds), ...idList(remote.deletedIds)])];
  const events = mergeById(remote.events, blob.events, new Set(deletedIds));
  return { ...blob, ...remote, events, deletedIds, initialized: true };
}

export function mergeRecognition(supabasePayload, blobPayload) {
  const remote = supabasePayload && typeof supabasePayload === 'object' ? supabasePayload : null;
  const blob = blobPayload && typeof blobPayload === 'object' ? blobPayload : null;
  if (!blob && !remote) return null;
  if (!remote) return blob;
  if (!blob) return remote;
  const deletedIds = [...new Set([...idList(blob.deletedIds), ...idList(remote.deletedIds)])];
  const items = mergeById(remote.items, blob.items, new Set(deletedIds));
  return {
    ...blob,
    ...remote,
    items,
    deletedIds,
    initialized: Boolean(remote.initialized || blob.initialized || items.length || deletedIds.length),
  };
}

export function mergeActivities(supabasePayload, blobPayload) {
  const remote = supabasePayload && typeof supabasePayload === 'object' ? supabasePayload : null;
  const blob = blobPayload && typeof blobPayload === 'object' ? blobPayload : null;
  if (!blob && !remote) return null;
  if (!remote) return blob;
  if (!blob) return remote;
  const deletedIds = [...new Set([...idList(blob.deletedIds), ...idList(remote.deletedIds)])];
  const activities = mergeById(remote.activities, blob.activities, new Set(deletedIds));
  const categories = [...new Set([
    ...(Array.isArray(remote.categories) ? remote.categories : []),
    ...(Array.isArray(blob.categories) ? blob.categories : []),
  ].filter((item) => typeof item === 'string' && item.trim()))];
  return {
    ...blob,
    ...remote,
    activities,
    categories,
    deletedIds,
    initialized: Boolean(remote.initialized || blob.initialized || activities.length || deletedIds.length),
  };
}

export function preferDurablePayload(supabasePayload, blobPayload) {
  if (supabasePayload) return supabasePayload;
  return blobPayload || null;
}

function rosterTime(payload) {
  const value = Date.parse(payload?.updatedAt || '');
  return Number.isFinite(value) ? value : 0;
}

function rosterHidden(payload) {
  return Array.isArray(payload?.hidden) ? payload.hidden.filter((id) => typeof id === 'string' && id) : [];
}

export function mergeRoster(left, right) {
  if (!left && !right) return null;
  if (!left) return right;
  if (!right) return left;
  const newer = rosterTime(left) >= rosterTime(right) ? left : right;
  const older = newer === left ? right : left;
  const hidden = [...new Set([...rosterHidden(left), ...rosterHidden(right)])];
  const blocked = new Set(hidden);
  const colleagues = (Array.isArray(newer.colleagues) ? newer.colleagues : Array.isArray(older.colleagues) ? older.colleagues : [])
    .filter((person) => person?.id && !blocked.has(String(person.id)));
  const patches = { ...(older.patches && typeof older.patches === 'object' ? older.patches : {}), ...(newer.patches && typeof newer.patches === 'object' ? newer.patches : {}) };
  for (const id of hidden) delete patches[id];
  return {
    colleagues,
    patches,
    hidden,
    updatedAt: newer.updatedAt || older.updatedAt,
  };
}

export async function readDocument(id) {
  return readSupabaseDocument(id, { force: true });
}

async function readBlob(id) {
  if (!blobToken() || !activeStoreId()) return { ok: false, payload: null };
  const result = await fetchBlob(`unica/${id}.json`);
  if (!result.ok) return { ok: false, payload: null };
  if (result.status === 404) return { ok: true, payload: null };
  try {
    return { ok: true, payload: JSON.parse(result.bytes.toString('utf8')) };
  } catch {
    return { ok: false, payload: null };
  }
}

async function writeSupabaseDocument(id, payload, version, { force = false } = {}) {
  if (storeForcedFailure()) return false;
  if (useMemoryStore()) {
    const current = MEMORY.get(id);
    if (current && (!version || current.updated_at !== version)) return false;
    if (!current && version) return false;
    if (current && refusesIncompleteOverwrite(current.payload, payload)) return false;
    const stamp = nextStamp();
    MEMORY.set(id, { payload, updated_at: stamp });
    return true;
  }
  if (supabaseConfigError()) return false;
  try {
    const stamp = nextStamp();
    const db = supabaseClient();
    if (!version) {
      const inserted = await withTimeout(
        db.from('unica_documents').insert({ id, payload, updated_at: stamp }).select('id'),
        force ? 12000 : supabaseTimeoutMs(),
      );
      if (inserted.error && (inserted.error.code === '23505' || /duplicate/i.test(inserted.error.message || ''))) return false;
      if (inserted.error) {
        const code = inserted.error.code || 'unknown';
        console.error('[unica] document write', code);
        noteSupabaseFailure(code);
        return false;
      }
      noteSupabaseSuccess();
      return true;
    }
    const updated = await withTimeout(
      db.from('unica_documents').update({ payload, updated_at: stamp }).eq('id', id).eq('updated_at', version).select('id'),
      force ? 12000 : supabaseTimeoutMs(),
    );
    if (updated.error) {
      const code = updated.error.code || 'unknown';
      console.error('[unica] document write', code);
      noteSupabaseFailure(code);
      return false;
    }
    if (!updated.data?.length) return false;
    noteSupabaseSuccess();
    return true;
  } catch (error) {
    const code = error?.code === 'timeout' ? 'timeout' : 'network';
    console.error('[unica] document write', code);
    noteSupabaseFailure(code);
    return false;
  }
}

async function writeDocument(id, payload) {
  const current = await readSupabaseDocument(id, { force: true });
  if (!current.ok) return false;
  if (current.payload && refusesIncompleteOverwrite(current.payload, payload)) {
    console.error('[unica] document write', 'incomplete');
    return false;
  }
  const stamped = payload && typeof payload === 'object' ? { ...payload, updatedAt: nextStamp() } : payload;
  return writeSupabaseDocument(id, stamped, current.version || '', { force: true });
}

export async function commitDocument(id, payload) {
  if (!useMemoryStore() && supabaseConfigError()) return false;
  return writeDocument(id, payload);
}

export async function commitDocumentAtVersion(id, payload, version) {
  if (storeForcedFailure()) return false;
  if (!useMemoryStore() && supabaseConfigError()) return false;
  const current = await readSupabaseDocument(id, { force: true });
  if (!current.ok) return false;
  if (current.payload && refusesIncompleteOverwrite(current.payload, payload)) return false;
  return writeSupabaseDocument(id, payload, version || '', { force: true });
}

export function resetMemoryStore() {
  MEMORY.clear();
}

function keepAcrossUpdates(id) {
  return id === 'account-passwords' || id === 'first-access';
}

export async function readDurableDocument(id) {
  return readDocument(id);
}

export async function writeDurableDocument(id, payload) {
  return commitDocument(id, payload);
}

async function writeRaw(pathname, body, contentType) {
  const token = blobToken();
  const storeId = activeStoreId();
  if (!token || !storeId) return false;
  if (!blobAvailable()) return false;
  try {
    const payload = typeof body === 'string' ? body : new Uint8Array(body);
    const response = await fetch(`https://vercel.com/api/blob/?pathname=${pathname}`, {
      method: 'PUT',
      headers: blobHeaders(token, storeId, {
        'x-vercel-blob-access': 'private',
        'x-content-type': contentType,
        'x-add-random-suffix': '0',
        'x-allow-overwrite': '1',
      }),
      body: payload,
      duplex: 'half',
      signal: AbortSignal.timeout(blobTimeoutMs()),
    });
    if (!response.ok) {
      console.error('[unica] document write', response.status);
      noteBlobFailure(String(response.status));
      return false;
    }
    noteBlobSuccess();
    return true;
  } catch (error) {
    const kind = error?.name === 'TimeoutError' || error?.code === 'timeout' ? 'timeout' : 'network';
    console.error('[unica] document write', kind);
    noteBlobFailure(kind);
    return false;
  }
}

async function writeBlob(id, payload) {
  return writeRaw(`unica/${id}.json`, JSON.stringify(payload), 'application/json');
}

const STICKER_FILE = /^stk-[a-f0-9]{16}$/;

function stickerRows(payload, key) {
  return Array.isArray(payload?.[key]) ? payload[key] : [];
}

function mergeStickerRows(left, right, key) {
  const seen = new Set();
  const rows = [];
  for (const item of [...left, ...right]) {
    const id = String(item?.id || '');
    const userId = String(item?.userId || '');
    const mark = key === 'gifs' ? `${userId}:${item?.url || id}` : `${userId}:${id}`;
    if (!id || !userId || seen.has(mark)) continue;
    seen.add(mark);
    rows.push(item);
  }
  return rows;
}

export async function readStickerLibrary() {
  if (supabaseConfigError()) return { mode: 'blob', ok: false, items: [], gifs: [] };
  const supabase = await readDocument('stickers');
  if (!supabase.ok) return { mode: 'blob', ok: false, items: [], gifs: [] };
  return {
    mode: 'blob',
    ok: true,
    items: stickerRows(supabase.payload, 'items'),
    gifs: stickerRows(supabase.payload, 'gifs'),
  };
}

export async function writeStickerLibrary(items, gifs = []) {
  return { mode: 'blob', ok: await writeDurableDocument('stickers', { items, gifs }) };
}

function looksLikeImage(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 12) return false;
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return true;
  if (bytes[0] === 0x89 && bytes.toString('ascii', 1, 4) === 'PNG') return true;
  if (bytes.toString('ascii', 0, 6) === 'GIF87a' || bytes.toString('ascii', 0, 6) === 'GIF89a') return true;
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return true;
  return false;
}

function mediaBytes(bytes) {
  const payload = Buffer.from(bytes);
  const copy = new Uint8Array(payload.byteLength);
  copy.set(payload);
  return copy;
}

async function writeSupabaseSticker(id, bytes, contentType) {
  if (!STICKER_FILE.test(id) || supabaseConfigError()) return false;
  try {
    const file = await withTimeout(
      supabaseClient().storage.from(MURAL_BUCKET).upload(`stickers/${id}`, mediaBytes(bytes), { contentType, upsert: true }),
      supabaseTimeoutMs(),
    );
    if (file.error) {
      console.error('[unica] sticker write', file.error.message || 'supabase');
      noteSupabaseFailure(file.error.message || 'unknown');
      return false;
    }
    noteSupabaseSuccess();
    return true;
  } catch (error) {
    const kind = error?.code === 'timeout' ? 'timeout' : 'network';
    console.error('[unica] sticker write', kind);
    noteSupabaseFailure(kind);
    return false;
  }
}

async function readSupabaseSticker(id) {
  if (!STICKER_FILE.test(id) || supabaseConfigError()) return null;
  try {
    const file = await withTimeout(
      supabaseClient().storage.from(MURAL_BUCKET).download(`stickers/${id}`),
      supabaseTimeoutMs(),
    );
    if (file.error || !file.data) return null;
    return { bytes: Buffer.from(await file.data.arrayBuffer()), type: file.data.type || '' };
  } catch (error) {
    noteSupabaseFailure(error?.code === 'timeout' ? 'timeout' : 'network');
    return null;
  }
}

export async function readStickerFile(id) {
  if (!STICKER_FILE.test(id)) return { ok: false, bytes: null, type: '' };
  const stored = await readSupabaseSticker(id);
  if (stored?.bytes?.length && looksLikeImage(stored.bytes)) {
    return { mode: 'supabase', ok: true, bytes: stored.bytes, type: stored.type || '' };
  }
  if (blobToken()) {
    const file = await getPrivate(`unica/stickers/${id}`);
    if (file?.bytes?.length && looksLikeImage(file.bytes)) {
      return { mode: 'blob', ok: true, bytes: file.bytes, type: file.type || '' };
    }
  }
  return { mode: 'local', ok: false, bytes: null, type: '' };
}

const PRIVATE_FILE = /^unica\/(?:stickers\/stk-[a-f0-9]{16}|uploads\/up-[a-f0-9]{16}(?:\.json)?)$/;

async function putPrivate(pathname, body, contentType) {
  if (!PRIVATE_FILE.test(pathname)) return false;
  return writeRaw(pathname, body, contentType);
}

async function getPrivate(pathname) {
  if (!PRIVATE_FILE.test(pathname)) return null;
  const result = await fetchBlob(pathname);
  if (!result.ok || result.status === 404 || !result.bytes) return null;
  return { bytes: result.bytes, type: result.type };
}

export async function writeStickerFile(id, bytes, contentType) {
  if (!STICKER_FILE.test(id)) return false;
  return writeSupabaseSticker(id, bytes, contentType);
}

const UPLOAD_FILE = /^up-[a-f0-9]{16}$/;

const MURAL_BUCKET = 'unica-mural';

function mediaTimeoutMs(size) {
  const extra = Math.ceil(Math.max(0, Number(size) || 0) / (256 * 1024)) * 1000;
  return Math.min(55000, Math.max(supabaseTimeoutMs(), 12000 + extra));
}

function duplicateStorage(error) {
  const message = String(error?.message || error || '');
  const status = String(error?.statusCode || error?.status || '');
  return status === '409' || /already exists|Duplicate|resource already exists/i.test(message);
}

function chunkStoragePath(id, offset) {
  return `uploads/chunks/${id}/${offset}`;
}

const STORAGE_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'audio/mpeg',
  'audio/mp4',
  'audio/m4a',
  'audio/wav',
  'audio/ogg',
  'audio/webm',
  'audio/aac',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'application/pdf',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/json',
]);

function storageContentType(mime) {
  const clean = String(mime || '').split(';')[0].trim().toLowerCase();
  if (STORAGE_MIME.has(clean)) return clean;
  if (clean.startsWith('video/')) return 'video/mp4';
  if (clean.startsWith('audio/')) return 'audio/mpeg';
  if (clean.startsWith('image/')) return 'image/jpeg';
  if (clean.startsWith('text/')) return 'text/plain';
  return 'application/pdf';
}

function storageTypeAttempts(preferred) {
  const first = storageContentType(preferred);
  return [...new Set([first, 'video/mp4', 'application/pdf', 'image/jpeg', 'application/json'])];
}

function mimeRejected(error) {
  const message = String(error?.message || '');
  return /mime type/i.test(message) && /not supported/i.test(message);
}

async function uploadStorageBytes(pathname, bytes, preferred) {
  const payload = mediaBytes(bytes);
  let last = null;
  for (const contentType of storageTypeAttempts(preferred)) {
    const result = await withTimeout(
      supabaseClient().storage.from(MURAL_BUCKET).upload(pathname, payload, { contentType, upsert: false }),
      mediaTimeoutMs(payload.length),
    );
    if (!result.error) {
      noteSupabaseSuccess();
      return { ok: true, duplicate: false };
    }
    last = result.error;
    if (duplicateStorage(result.error)) return { ok: true, duplicate: true };
    if (!mimeRejected(result.error)) break;
  }
  return { ok: false, error: last };
}

async function writeSupabaseUpload(id, bytes, contentType, meta) {
  if (!UPLOAD_FILE.test(id) || supabaseConfigError()) return false;
  try {
    const db = supabaseClient();
    const payload = mediaBytes(bytes);
    const file = await uploadStorageBytes(`uploads/${id}`, bytes, contentType);
    if (!file.ok) {
      console.error('[unica] media write', file.error?.message || 'supabase');
      noteSupabaseFailure(file.error?.message || 'unknown');
      return false;
    }
    if (file.duplicate) {
      const stored = await readSupabaseUpload(id);
      if (!stored?.bytes?.length || stored.bytes.length !== payload.length) {
        console.error('[unica] media write', 'duplicate');
        return false;
      }
    }
    const info = await withTimeout(
      db.storage.from(MURAL_BUCKET).upload(`uploads/${id}.json`, mediaBytes(Buffer.from(JSON.stringify({
        name: String(meta?.name || 'arquivo').slice(0, 180),
        mime: contentType,
        size: payload.length,
        ownerId: String(meta?.ownerId || ''),
      }))), { contentType: 'application/json', upsert: false }),
      supabaseTimeoutMs(),
    );
    if (info.error && !duplicateStorage(info.error)) {
      console.error('[unica] media write', info.error.message || 'meta');
      noteSupabaseFailure(info.error.message || 'unknown');
      return false;
    }
    noteSupabaseSuccess();
    return true;
  } catch (error) {
    const stored = await readSupabaseUpload(id);
    if (stored?.bytes?.length === Buffer.from(bytes).length) {
      noteSupabaseSuccess();
      return true;
    }
    const kind = error?.code === 'timeout' ? 'timeout' : 'network';
    console.error('[unica] media write', kind);
    noteSupabaseFailure(kind);
    return false;
  }
}

async function readSupabaseUpload(id) {
  if (!UPLOAD_FILE.test(id) || supabaseConfigError()) return null;
  try {
    const db = supabaseClient();
    const file = await db.storage.from(MURAL_BUCKET).download(`uploads/${id}`);
    if (file.error || !file.data) return null;
    const bytes = Buffer.from(await file.data.arrayBuffer());
    const info = await db.storage.from(MURAL_BUCKET).download(`uploads/${id}.json`);
    if (!info.error && info.data) {
      try {
        const meta = JSON.parse(await info.data.text());
        return { bytes, mime: String(meta.mime || file.data.type || 'application/octet-stream'), name: String(meta.name || 'arquivo') };
      } catch {
        /* use the file headers */
      }
    }
    return { bytes, mime: file.data.type || 'application/octet-stream', name: 'arquivo' };
  } catch {
    return null;
  }
}

function uploadRecord(id, bytes, contentType, meta) {
  return {
    name: String(meta?.name || 'arquivo').slice(0, 180),
    mime: contentType,
    size: bytes.length,
    ownerId: String(meta?.ownerId || ''),
    data: Buffer.from(bytes).toString('base64'),
  };
}

function ownerFromMeta(meta) {
  return String(meta?.ownerId || '').trim();
}

export async function writeUploadFile(id, bytes, contentType, meta) {
  if (!UPLOAD_FILE.test(id) || storeForcedFailure()) return false;
  const payload = Buffer.from(bytes);
  if (useMemoryStore()) return commitDocument(`media-${id}`, uploadRecord(id, payload, contentType, meta));
  if (supabaseConfigError()) return false;
  if (await writeSupabaseUpload(id, payload, contentType, meta)) return true;
  if (payload.length > 5_500_000) return false;
  return commitDocument(`media-${id}`, uploadRecord(id, payload, contentType, meta));
}

function sessionPayload(meta) {
  return {
    name: String(meta?.name || 'arquivo').slice(0, 180),
    mime: String(meta?.mime || ''),
    size: Number(meta?.size || 0),
    received: Number(meta?.received || 0),
    ownerId: String(meta?.ownerId || ''),
    parts: Array.isArray(meta?.parts) ? meta.parts.filter((part) => Number.isInteger(part) && part >= 0).slice(0, 400) : [],
  };
}

async function writePiece(id, payload) {
  if (supabaseConfigError() && !useMemoryStore()) return false;
  return commitDocument(id, payload);
}

async function readPiece(id) {
  if (!useMemoryStore() && supabaseConfigError()) return null;
  const doc = await readSupabaseDocument(id, { force: true });
  if (doc.ok && doc.payload && typeof doc.payload === 'object') return doc.payload;
  return null;
}

export async function saveUploadSession(id, meta) {
  if (!UPLOAD_FILE.test(id)) return false;
  return writePiece(`upload-session-${id}`, sessionPayload(meta));
}

export async function readUploadOwner(id) {
  if (!UPLOAD_FILE.test(id)) return '';
  if (!supabaseConfigError()) {
    try {
      const info = await supabaseClient().storage.from(MURAL_BUCKET).download(`uploads/${id}.json`);
      if (!info.error && info.data) {
        const owner = ownerFromMeta(JSON.parse(await info.data.text()));
        if (owner) return owner;
      }
    } catch {
      /* o dono ainda pode estar no blob ou na sessão */
    }
    try {
      const packed = await readSupabaseDocument(`media-${id}`);
      const owner = packed.ok ? ownerFromMeta(packed.payload) : '';
      if (owner) return owner;
    } catch {
      /* segue para o blob */
    }
  }
  if (blobToken()) {
    try {
      const info = await getPrivate(`unica/uploads/${id}.json`);
      if (info?.bytes?.length) {
        const owner = ownerFromMeta(JSON.parse(info.bytes.toString('utf8')));
        if (owner) return owner;
      }
    } catch {
      /* o registro compacto ainda pode ter o dono */
    }
    try {
      const packed = await fetchBlob(`unica/media/${id}.json`);
      if (packed.ok && packed.bytes?.length) {
        const owner = ownerFromMeta(JSON.parse(packed.bytes.toString('utf8')));
        if (owner) return owner;
      }
    } catch {
      /* a sessão do envio ainda pode ter o dono */
    }
  }
  try {
    const session = await loadUploadSession(id);
    return String(session?.ownerId || '').trim();
  } catch {
    return '';
  }
}

function chunkedRecord(id, meta) {
  return {
    name: String(meta?.name || 'arquivo').slice(0, 180),
    mime: String(meta?.mime || ''),
    size: Number(meta?.size || 0),
    ownerId: String(meta?.ownerId || ''),
    parts: Array.isArray(meta?.parts) ? meta.parts.filter((part) => Number.isInteger(part) && part >= 0).slice(0, 400) : [],
    chunked: true,
  };
}

export async function saveChunkedUpload(id, meta) {
  if (!UPLOAD_FILE.test(id)) return false;
  const payload = chunkedRecord(id, meta);
  if (!payload.size || !payload.parts.length) return false;
  if (useMemoryStore() || supabaseConfigError()) return writePiece(`upload-file-${id}`, payload);
  try {
    const result = await uploadStorageBytes(`uploads/${id}.json`, Buffer.from(JSON.stringify(payload)), 'application/json');
    if (result.ok && !result.duplicate) {
      noteSupabaseSuccess();
      return true;
    }
    if (result.duplicate) {
      const existing = await loadChunkedUpload(id);
      if (existing?.size === payload.size && existing.parts.length === payload.parts.length) return true;
    }
    console.error('[unica] media write', result.error?.message || 'meta');
  } catch (error) {
    console.error('[unica] media write', error?.code === 'timeout' ? 'timeout' : 'meta');
  }
  return writePiece(`upload-file-${id}`, payload);
}

export async function loadChunkedUpload(id) {
  if (!UPLOAD_FILE.test(id)) return null;
  if (!supabaseConfigError()) {
    try {
      const info = await supabaseClient().storage.from(MURAL_BUCKET).download(`uploads/${id}.json`);
      if (!info.error && info.data) {
        const meta = JSON.parse(await info.data.text());
        if (meta?.chunked && Number(meta.size) > 0 && Array.isArray(meta.parts) && meta.parts.length) {
          return {
            name: String(meta.name || 'arquivo'),
            mime: String(meta.mime || ''),
            size: Number(meta.size),
            ownerId: String(meta.ownerId || ''),
            parts: meta.parts.filter((part) => Number.isInteger(part) && part >= 0),
          };
        }
      }
    } catch {
      /* o registro compacto ainda pode ter o arquivo em pedaços */
    }
  }
  const payload = await readPiece(`upload-file-${id}`);
  if (!payload?.chunked || !Number(payload.size) || !Array.isArray(payload.parts) || !payload.parts.length) return null;
  return {
    name: String(payload.name || 'arquivo'),
    mime: String(payload.mime || ''),
    size: Number(payload.size),
    ownerId: String(payload.ownerId || ''),
    parts: payload.parts.filter((part) => Number.isInteger(part) && part >= 0),
  };
}

export async function readChunkedSlice(id, start, end) {
  const meta = await loadChunkedUpload(id);
  if (!meta) return null;
  const pieces = [];
  for (let index = 0; index < meta.parts.length; index += 1) {
    const offset = meta.parts[index];
    if (offset > end) break;
    const next = meta.parts[index + 1];
    if (Number.isInteger(next) && next - 1 < start) continue;
    const chunk = await readUploadChunk(id, offset);
    if (!chunk?.length) return null;
    const chunkEnd = offset + chunk.length - 1;
    if (chunkEnd < start) continue;
    pieces.push(chunk.subarray(Math.max(0, start - offset), Math.min(chunk.length, end - offset + 1)));
  }
  if (!pieces.length) return null;
  return Buffer.concat(pieces);
}

export async function loadUploadSession(id) {
  if (!UPLOAD_FILE.test(id)) return null;
  const payload = await readPiece(`upload-session-${id}`);
  if (!payload) return null;
  const size = Number(payload.size || 0);
  const received = Number(payload.received || 0);
  if (!Number.isFinite(size) || size <= 0 || !Number.isFinite(received) || received < 0) return null;
  return {
    id,
    name: String(payload.name || 'arquivo').slice(0, 180),
    mime: String(payload.mime || ''),
    size,
    received,
    ownerId: String(payload.ownerId || ''),
    done: false,
    parts: Array.isArray(payload.parts) ? payload.parts.filter((part) => Number.isInteger(part) && part >= 0) : [],
  };
}

function chunkPieceId(id, offset) {
  if (!UPLOAD_FILE.test(id) || !Number.isInteger(offset) || offset < 0) return '';
  return `upload-chunk-${id}-${offset}`;
}

async function readStorageChunk(id, offset) {
  if (!UPLOAD_FILE.test(id) || supabaseConfigError()) return null;
  try {
    const file = await supabaseClient().storage.from(MURAL_BUCKET).download(chunkStoragePath(id, offset));
    if (file.error || !file.data) return null;
    const bytes = Buffer.from(await file.data.arrayBuffer());
    return bytes.length ? bytes : null;
  } catch {
    return null;
  }
}

export async function saveUploadChunk(id, offset, bytes) {
  const piece = chunkPieceId(id, offset);
  if (!piece) return false;
  const payload = Buffer.from(bytes);
  if (!payload.length) return false;
  if (useMemoryStore() || supabaseConfigError()) {
    return writePiece(piece, { data: payload.toString('base64') });
  }
  try {
    const result = await uploadStorageBytes(chunkStoragePath(id, offset), payload, 'video/mp4');
    if (result.ok && !result.duplicate) return true;
    if (result.duplicate) {
      const existing = await readStorageChunk(id, offset);
      if (existing?.length === payload.length) return true;
    }
    console.error('[unica] media write', result.error?.message || 'chunk');
  } catch (error) {
    const existing = await readStorageChunk(id, offset);
    if (existing?.length === payload.length) return true;
    console.error('[unica] media write', error?.code === 'timeout' ? 'timeout' : 'chunk');
  }
  return writePiece(piece, { data: payload.toString('base64') });
}

export async function readUploadChunk(id, offset) {
  const piece = chunkPieceId(id, offset);
  if (!piece) return null;
  const stored = await readStorageChunk(id, offset);
  if (stored?.length) return stored;
  const payload = await readPiece(piece);
  if (!payload || typeof payload.data !== 'string' || !payload.data) return null;
  return Buffer.from(payload.data, 'base64');
}

export async function deleteUploadPieces(id, offsets) {
  if (!UPLOAD_FILE.test(id) || supabaseConfigError()) return;
  const parts = (Array.isArray(offsets) ? offsets : []).filter((offset) => Number.isInteger(offset) && offset >= 0);
  const ids = [`upload-session-${id}`, ...parts.map((offset) => `upload-chunk-${id}-${offset}`)];
  try {
    await supabaseClient().from('unica_documents').delete().in('id', ids);
  } catch {
    /* the photo is already stored */
  }
  try {
    if (parts.length) await supabaseClient().storage.from(MURAL_BUCKET).remove(parts.map((offset) => chunkStoragePath(id, offset)));
  } catch {
    /* the video is already stored */
  }
}

function packedUpload(payload) {
  if (!payload || typeof payload !== 'object' || typeof payload.data !== 'string' || !payload.data) return null;
  return {
    bytes: Buffer.from(payload.data, 'base64'),
    mime: String(payload.mime || 'application/octet-stream'),
    name: String(payload.name || 'arquivo'),
  };
}

function fileUpload(bytes, mime, name) {
  if (!bytes?.length) return null;
  return { bytes, mime: mime || 'application/octet-stream', name: name || 'arquivo' };
}

async function readBlobUpload(pathname) {
  const result = await fetchBlob(pathname);
  if (!result.ok || result.status === 404 || !result.bytes?.length) return null;
  return fileUpload(result.bytes, result.type, 'arquivo');
}

async function readPackedBlob(pathname) {
  const packed = await fetchBlob(pathname);
  if (!packed.ok || !packed.bytes?.length) return null;
  try {
    return packedUpload(JSON.parse(packed.bytes.toString('utf8')));
  } catch {
    return null;
  }
}

async function listBlobPrefix(prefix) {
  const token = blobToken();
  const storeId = activeStoreId();
  if (!token || !storeId) return [];
  try {
    const response = await fetch(`https://vercel.com/api/blob?prefix=${encodeURIComponent(prefix)}&limit=1000`, {
      headers: blobHeaders(token, storeId),
    });
    if (!response.ok) return [];
    const body = await response.json();
    return Array.isArray(body?.blobs) ? body.blobs : [];
  } catch {
    return [];
  }
}

async function readListedBlob(id) {
  const prefixes = [`unica/uploads/${id}`, `unica/media/${id}`, `unica/${id}`, id];
  for (const prefix of prefixes) {
    const blobs = await listBlobPrefix(prefix);
    for (const blob of blobs) {
      const pathname = String(blob?.pathname || '');
      if (!pathname || pathname.endsWith('.json')) continue;
      const file = await readBlobUpload(pathname);
      if (file) return file;
    }
    for (const blob of blobs) {
      const pathname = String(blob?.pathname || '');
      if (!pathname.endsWith('.json')) continue;
      const packed = await readPackedBlob(pathname);
      if (packed) return packed;
    }
  }
  return null;
}

async function downloadSupabasePath(pathname) {
  if (supabaseConfigError()) return null;
  try {
    const file = await supabaseClient().storage.from(MURAL_BUCKET).download(pathname);
    if (file.error || !file.data) return null;
    const bytes = Buffer.from(await file.data.arrayBuffer());
    return fileUpload(bytes, file.data.type, 'arquivo');
  } catch {
    return null;
  }
}

async function readListedSupabase(id) {
  if (supabaseConfigError()) return null;
  const folders = ['uploads', 'media', ''];
  try {
    const db = supabaseClient();
    for (const folder of folders) {
      const listed = await db.storage.from(MURAL_BUCKET).list(folder, { limit: 1000, search: id });
      const rows = Array.isArray(listed.data) ? listed.data : [];
      for (const row of rows) {
        const name = String(row?.name || '');
        if (!name.startsWith(id) || name.endsWith('.json')) continue;
        const pathname = folder ? `${folder}/${name}` : name;
        const file = await downloadSupabasePath(pathname);
        if (file) return file;
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function readDocumentUpload(id) {
  const keys = [`media-${id}`, `upload-${id}`, id, `photo-${id}`];
  for (const key of keys) {
    const doc = await readSupabaseDocument(key);
    const packed = packedUpload(doc.payload);
    if (doc.ok && packed) return packed;
  }
  return null;
}

async function readChunkedUpload(id) {
  const saved = await loadChunkedUpload(id);
  const session = saved || await loadUploadSession(id);
  const offsets = Array.isArray(session?.parts) ? session.parts : [];
  if (!offsets.length) return null;
  const parts = [];
  for (const offset of offsets) {
    const chunk = await readUploadChunk(id, offset);
    if (!chunk?.length) return null;
    parts.push(chunk);
  }
  const bytes = Buffer.concat(parts);
  if (session.size && bytes.length !== session.size) return null;
  return fileUpload(bytes, session.mime, session.name);
}

function largerUpload(left, right) {
  if (left && right) return left.bytes.length >= right.bytes.length ? left : right;
  return left || right;
}

const uploadMemo = new Map();
const uploadHeadMemo = new Map();

function rememberUpload(id, file) {
  if (!file?.bytes?.length) return file;
  uploadMemo.set(id, file);
  if (uploadMemo.size > 8) uploadMemo.delete(uploadMemo.keys().next().value);
  return file;
}

async function signedStorageUrl(pathname) {
  if (supabaseConfigError()) return '';
  try {
    const signed = await supabaseClient().storage.from(MURAL_BUCKET).createSignedUrl(pathname, 120);
    return signed.error || !signed.data?.signedUrl ? '' : signed.data.signedUrl;
  } catch {
    return '';
  }
}

async function fetchUrlRange(url, start, end, headers = {}) {
  try {
    const response = await fetch(url, { headers: { ...headers, Range: `bytes=${start}-${end}` } });
    if (response.status !== 206 && response.status !== 200) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    const total = /\/(\d+)\s*$/.exec(response.headers.get('content-range') || '');
    const size = total ? Number(total[1]) : Number(response.headers.get('content-length') || 0);
    if (!bytes.length && size <= 0) return null;
    if (response.status === 200 && bytes.length > end - start + 1) {
      return { bytes: bytes.subarray(start, Math.min(bytes.length, end + 1)), size: bytes.length, type: response.headers.get('content-type') || '', whole: bytes };
    }
    return { bytes, size: size || bytes.length, type: response.headers.get('content-type') || '' };
  } catch {
    return null;
  }
}

async function remoteUploadHead(id) {
  const cached = uploadHeadMemo.get(id);
  if (cached) return cached;
  const paths = [`uploads/${id}`, `uploads/${id}.mp4`, `media/${id}`, id];
  for (const pathname of paths) {
    const signed = await signedStorageUrl(pathname);
    if (!signed) continue;
    const head = await fetchUrlRange(signed, 0, 0);
    if (head?.size) {
      const found = { source: 'supabase', pathname, size: head.size, mime: head.type, sample: head.bytes };
      uploadHeadMemo.set(id, found);
      return found;
    }
  }
  if (blobToken()) {
    const blob = await fetchBlob(`unica/uploads/${id}`, 'bytes=0-0');
    if (blob.ok && blob.size) {
      const found = { source: 'blob', pathname: `unica/uploads/${id}`, size: blob.size, mime: blob.type, sample: blob.bytes };
      uploadHeadMemo.set(id, found);
      return found;
    }
  }
  return null;
}

export async function statUploadFile(id) {
  if (!UPLOAD_FILE.test(id)) return null;
  const cached = uploadMemo.get(id);
  if (cached?.bytes?.length) return { size: cached.bytes.length, mime: cached.mime, name: cached.name, sample: cached.bytes.subarray(0, 64) };
  const remote = await remoteUploadHead(id);
  if (remote) {
    let mime = remote.mime || 'application/octet-stream';
    let name = 'arquivo';
    if (remote.source === 'blob') {
      const info = await getPrivate(`unica/uploads/${id}.json`);
      if (info?.bytes?.length) {
        try {
          const meta = JSON.parse(info.bytes.toString('utf8'));
          mime = String(meta.mime || mime);
          name = String(meta.name || name);
        } catch {
          /* the file headers are enough to start playback */
        }
      }
    } else {
      const signed = await signedStorageUrl(`uploads/${id}.json`);
      if (signed) {
        try {
          const response = await fetch(signed);
          if (response.ok) {
            const meta = JSON.parse(await response.text());
            mime = String(meta.mime || mime);
            name = String(meta.name || name);
          }
        } catch {
          /* the file headers are enough to start playback */
        }
      }
    }
    return { size: remote.size, mime, name, sample: remote.sample || Buffer.alloc(0), remote };
  }
  const chunked = await loadChunkedUpload(id);
  if (chunked?.size) {
    const first = await readUploadChunk(id, chunked.parts[0] ?? 0);
    return { size: chunked.size, mime: chunked.mime, name: chunked.name, sample: (first || Buffer.alloc(0)).subarray(0, 64) };
  }
  const stored = rememberUpload(id, await readUploadFile(id));
  if (!stored?.bytes?.length) return null;
  return { size: stored.bytes.length, mime: stored.mime, name: stored.name, sample: stored.bytes.subarray(0, 64) };
}

export async function readUploadSlice(id, start, end) {
  const cached = uploadMemo.get(id);
  if (cached?.bytes?.length) return Buffer.from(cached.bytes.subarray(start, end + 1));
  const remote = await remoteUploadHead(id);
  if (remote?.source === 'supabase') {
    const signed = await signedStorageUrl(remote.pathname);
    const slice = signed ? await fetchUrlRange(signed, start, end) : null;
    if (slice?.whole) rememberUpload(id, { bytes: slice.whole, mime: remote.mime, name: 'arquivo' });
    if (slice?.bytes?.length) return slice.bytes;
  }
  if (remote?.source === 'blob') {
    const slice = await fetchBlob(remote.pathname, `bytes=${start}-${end}`);
    if (slice.ok && slice.bytes?.length) {
      if (slice.status === 200 && slice.bytes.length > end - start + 1) {
        rememberUpload(id, { bytes: slice.bytes, mime: remote.mime, name: 'arquivo' });
        return Buffer.from(slice.bytes.subarray(start, end + 1));
      }
      return slice.bytes;
    }
  }
  const chunked = await readChunkedSlice(id, start, end);
  if (chunked?.length) return chunked;
  const stored = rememberUpload(id, await readUploadFile(id));
  if (!stored?.bytes?.length) return null;
  return Buffer.from(stored.bytes.subarray(start, end + 1));
}

export async function readUploadFile(id) {
  if (!UPLOAD_FILE.test(id)) return null;
  let found = await readSupabaseUpload(id);
  found = largerUpload(found, await readDocumentUpload(id));
  if (!found) found = await readListedSupabase(id);
  const extras = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
  if (!found) {
    for (const ext of extras) {
      found = await downloadSupabasePath(`uploads/${id}.${ext}`);
      if (found) break;
      found = await downloadSupabasePath(`${id}.${ext}`);
      if (found) break;
    }
  }
  if (!found) found = await downloadSupabasePath(`media/${id}`);
  if (!found) found = await downloadSupabasePath(id);
  if (!found) found = await readChunkedUpload(id);
  if (found) return found;
  if (!blobToken()) return null;
  const info = await getPrivate(`unica/uploads/${id}.json`);
  const file = await getPrivate(`unica/uploads/${id}`);
  if (file?.bytes?.length) {
    let mime = file.type || 'application/octet-stream';
    let name = 'arquivo';
    if (info?.bytes?.length) {
      try {
        const meta = JSON.parse(info.bytes.toString('utf8'));
        mime = String(meta.mime || mime);
        name = String(meta.name || name);
      } catch {
        /* the file bytes are enough to show the photo */
      }
    }
    found = { bytes: file.bytes, mime, name };
  }
  if (!found) found = await readPackedBlob(`unica/media/${id}.json`);
  if (!found) found = await readBlobUpload(`unica/uploads/${id}.jpg`);
  if (!found) found = await readBlobUpload(`unica/uploads/${id}.png`);
  if (!found) found = await readBlobUpload(`unica/uploads/${id}.webp`);
  if (!found) found = await readBlobUpload(`unica/uploads/${id}.gif`);
  if (!found) found = await readBlobUpload(`unica/${id}`);
  if (!found) found = await readListedBlob(id);
  return found;
}

export async function openDocuments() {
  return { async flush() {} };
}

export async function writeWallpaper(bytes, contentType = 'image/jpeg') {
  if (supabaseConfigError() || !bytes?.length) return false;
  try {
    const file = await withTimeout(
      supabaseClient().storage.from(MURAL_BUCKET).upload('settings/calendar-wallpaper', mediaBytes(bytes), { contentType, upsert: true }),
      supabaseTimeoutMs(),
    );
    if (file.error) {
      console.error('[unica] wallpaper write', file.error.message || 'supabase');
      noteSupabaseFailure(file.error.message || 'unknown');
      return false;
    }
    noteSupabaseSuccess();
    return true;
  } catch (error) {
    noteSupabaseFailure(error?.code === 'timeout' ? 'timeout' : 'network');
    return false;
  }
}

export async function readWallpaper() {
  if (supabaseConfigError()) return null;
  try {
    const file = await supabaseClient().storage.from(MURAL_BUCKET).download('settings/calendar-wallpaper');
    if (file.error || !file.data) return null;
    return Buffer.from(await file.data.arrayBuffer());
  } catch {
    return null;
  }
}

export async function deleteWallpaper() {
  if (supabaseConfigError()) return false;
  try {
    const removed = await supabaseClient().storage.from(MURAL_BUCKET).remove(['settings/calendar-wallpaper']);
    return !removed.error;
  } catch {
    return false;
  }
}
