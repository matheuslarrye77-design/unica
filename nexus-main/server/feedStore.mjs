import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { serverSecretKey, supabaseConfigError } from './auth/supabaseStore.mjs';
import { mergeFeed, refusesIncompleteOverwrite } from './durable.mjs';
import { ipv4Fetch } from './net.mjs';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));

export const FEED_UNAVAILABLE = 'Não foi possível salvar. O mural não foi alterado.';
export const FEED_LOAD_UNAVAILABLE = 'Não foi possível abrir o mural. As publicações não foram substituídas.';

const SEED_IDS = new Set([
  'post-ana',
  'post-comunicado',
  'post-reconhecimento',
  'post-lideranca',
  'post-enquete',
  'post-evento',
  'post-texto',
]);

function blobToken(env = process.env) {
  return String(env.BLOB_READ_WRITE_TOKEN || '').trim();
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

function blobStoreId(env = process.env) {
  return String(env.BLOB_STORE_ID || '').trim().replace(/^store_/, '') || storeIdFromToken(blobToken(env));
}

export function feedDocumentId(env = process.env) {
  const named = String(env.FEED_DOCUMENT_ID || '').trim();
  if (named) return named;
  const stage = String(env.VERCEL_ENV || '').trim();
  if (stage === 'preview') return 'feed-preview';
  if (stage === 'development') return 'feed-development';
  if (stage === 'production' || env.VERCEL || env.RENDER === 'true') return 'feed';
  return 'feed-development';
}

export function emptyFeed() {
  return { posts: [], reposts: [], saved: {}, deletedIds: [], deletedRepostIds: [] };
}

let lastFeedStampMs = 0;

function nextFeedStamp() {
  const now = Date.now();
  lastFeedStampMs = now > lastFeedStampMs ? now : lastFeedStampMs + 1;
  return new Date(lastFeedStampMs).toISOString();
}

function keepComments(post) {
  return Array.isArray(post.comments) ? post.comments : [];
}

function keepReactions(post) {
  if (Array.isArray(post.reactions)) return post.reactions;
  return (Array.isArray(post.likedBy) ? post.likedBy : []).map((id) => ({ userId: id, name: 'Colaborador', kind: 'like' }));
}

function keepPost(post) {
  const comments = keepComments(post);
  const reactions = keepReactions(post);
  return {
    ...post,
    comments,
    reactions,
    likedBy: [...new Set(reactions.map((item) => item.userId).filter(Boolean))],
    likes: reactions.length,
  };
}

function nestedKept(intended, loaded) {
  const byId = new Map((loaded.posts ?? []).map((post) => [post.id, post]));
  for (const post of intended.posts ?? []) {
    const stored = byId.get(post.id);
    if (!stored) return false;
    const gotComments = new Set((stored.comments ?? []).map((comment) => comment.id));
    for (const comment of post.comments ?? []) {
      if (comment?.id && !gotComments.has(comment.id)) return false;
    }
    const gotReactions = new Set((stored.reactions ?? []).map((item) => `${item.userId}:${item.kind}`));
    for (const item of post.reactions ?? []) {
      if (item?.userId && !gotReactions.has(`${item.userId}:${item.kind}`)) return false;
    }
  }
  return true;
}

export function normalizeFeed(parsed) {
  const source = parsed && typeof parsed === 'object' ? parsed : {};
  const deleted = new Set(Array.isArray(source.deletedIds) ? source.deletedIds : []);
  const deletedReposts = new Set(Array.isArray(source.deletedRepostIds) ? source.deletedRepostIds : []);
  const posts = (Array.isArray(source.posts) ? source.posts : []).filter((post) => post?.id && !deleted.has(post.id));
  const seen = new Set();
  const unique = [];
  for (const post of posts) {
    if (seen.has(post.id)) continue;
    seen.add(post.id);
    unique.push(keepPost(post));
  }
  const reposts = (Array.isArray(source.reposts) ? source.reposts : []).filter((item) => item?.id && !deletedReposts.has(item.id));
  return {
    posts: unique,
    reposts,
    saved: source.saved && typeof source.saved === 'object' ? source.saved : {},
    deletedIds: [...deleted],
    deletedRepostIds: [...deletedReposts],
  };
}

function withoutSeeds(store) {
  const next = normalizeFeed(store);
  return {
    ...next,
    posts: next.posts.filter((post) => !SEED_IDS.has(post.id)),
  };
}

function localFile(dir) {
  return path.join(dir, 'feed.json');
}

function readLocal(dir) {
  try {
    return normalizeFeed(JSON.parse(fs.readFileSync(localFile(dir), 'utf8')));
  } catch {
    return emptyFeed();
  }
}

function readBundledFeed() {
  const candidates = [
    path.resolve(process.cwd(), 'data', 'feed.json'),
    path.resolve(here, '..', 'data', 'feed.json'),
    path.resolve('/var/task/data/feed.json'),
  ];
  for (const file of candidates) {
    try {
      return normalizeFeed(JSON.parse(fs.readFileSync(file, 'utf8')));
    } catch {
      /* tenta o próximo caminho do pacote */
    }
  }
  try {
    return normalizeFeed(require('../data/feed.json'));
  } catch {
    return emptyFeed();
  }
}

function readFallback(dir, bundledFallback) {
  let store = readLocal(dir);
  if (!bundledFallback) return store;
  return normalizeFeed(mergeFeed(store, readBundledFeed()));
}

function hasFeed(store) {
  return Boolean(store.posts.length || store.reposts.length || store.deletedIds.length || store.deletedRepostIds.length);
}

function writeLocal(dir, store) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(localFile(dir), JSON.stringify(normalizeFeed(store)));
}

function client(env) {
  return createClient(env.SUPABASE_URL, serverSecretKey(env), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: ipv4Fetch },
  });
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withTimeout(task, ms) {
  let timer;
  try {
    return await Promise.race([
      task,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'timeout' })), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function unavailable(detail = 'unknown') {
  console.error('[unica] mural storage', detail);
  return { error: 'storage', kind: 'storage', message: FEED_UNAVAILABLE };
}

async function writeBlobFeed(env, store) {
  const token = blobToken(env);
  const storeId = blobStoreId(env);
  if (!token || !storeId) return false;
  try {
    const response = await withTimeout(fetch(`https://vercel.com/api/blob/?pathname=${encodeURIComponent('unica/feed.json')}`, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${token}`,
        'x-api-version': '13',
        'x-vercel-blob-store-id': storeId,
        'x-vercel-blob-access': 'private',
        'x-content-type': 'application/json',
        'x-add-random-suffix': '0',
        'x-allow-overwrite': '1',
      },
      body: JSON.stringify(store),
    }), 8000);
    return response.ok;
  } catch {
    return false;
  }
}

async function readBlobFeed(env) {
  const token = blobToken(env);
  const storeId = blobStoreId(env);
  if (!token || !storeId) return { ok: true, payload: null };
  try {
    const response = await withTimeout(fetch(`https://${storeId}.private.blob.vercel-storage.com/unica/feed.json`, {
      headers: {
        authorization: `Bearer ${token}`,
        'x-api-version': '13',
        'x-vercel-blob-store-id': storeId,
      },
    }), 8000);
    if (response.status === 404) return { ok: true, payload: null };
    if (!response.ok) return { ok: false, detail: String(response.status) };
    return { ok: true, payload: JSON.parse(await response.text()) };
  } catch (error) {
    return { ok: false, detail: error?.code === 'timeout' ? 'timeout' : 'network' };
  }
}

export function createFeedStore(options = {}) {
  const env = options.env ?? process.env;
  const dir = options.dir ?? path.resolve(process.cwd(), 'data');
  const timeoutMs = options.timeoutMs ?? 12000;
  const retries = options.retries ?? 8;
  const migrateBlob = options.migrateBlob ?? ((stageEnv) => readBlobFeed(stageEnv));
  const configured = Boolean(env.SUPABASE_URL && serverSecretKey(env));
  const remote = Boolean(options.remote) || Boolean(env.VERCEL) || configured;
  const id = feedDocumentId(env);

  async function loadRow() {
    if (!remote) {
      if (env.VERCEL) return unavailable('config');
      return { store: readLocal(dir), version: 'local', id };
    }
    if (supabaseConfigError(env)) return unavailable('config');
    try {
      const db = options.client ?? client(env);
      const result = await withTimeout(db.from('unica_documents').select('payload, updated_at').eq('id', id).maybeSingle(), timeoutMs);
      if (result.error) return unavailable(result.error.code || 'unknown');
      if (result.data && (result.data.payload == null || typeof result.data.payload !== 'object')) {
        return unavailable('payload');
      }
      if (result.data?.payload) {
        return {
          store: normalizeFeed(result.data.payload),
          version: result.data.updated_at || '',
          id,
        };
      }
      return { store: emptyFeed(), version: '', id, missing: true };
    } catch (error) {
      return unavailable(error?.code === 'timeout' ? 'timeout' : 'network');
    }
  }

  async function saveRow(store, version, current) {
    const payload = normalizeFeed(store);
    if (!remote) {
      writeLocal(dir, payload);
      return { ok: true, version: 'local' };
    }
    if (supabaseConfigError(env)) return { ok: false, error: unavailable('config') };
    if (version && current && refusesIncompleteOverwrite(current, payload)) {
      return { ok: false, error: unavailable('incomplete') };
    }
    if (!version && !hasFeed(payload)) return { ok: false, error: unavailable('empty') };
    const stamp = nextFeedStamp();
    try {
      const db = options.client ?? client(env);
      if (!version) {
        const inserted = await withTimeout(db.from('unica_documents').insert({ id, payload, updated_at: stamp }).select('id'), timeoutMs);
        if (inserted.error && (inserted.error.code === '23505' || /duplicate/i.test(inserted.error.message || ''))) {
          return { ok: false, conflict: true };
        }
        if (inserted.error) return { ok: false, error: unavailable(inserted.error.code || 'unknown') };
        return { ok: true, version: stamp };
      }
      const updated = await withTimeout(
        db.from('unica_documents').update({ payload, updated_at: stamp }).eq('id', id).eq('updated_at', version).select('id'),
        timeoutMs,
      );
      if (updated.error) return { ok: false, error: unavailable(updated.error.code || 'unknown') };
      if (!updated.data?.length) return { ok: false, conflict: true };
      return { ok: true, version: stamp };
    } catch (error) {
      return { ok: false, error: unavailable(error?.code === 'timeout' ? 'timeout' : 'network') };
    }
  }

  return {
    id,
    remote,
    async load() {
      return loadRow();
    },
    async mutate(mutator) {
      let last = null;
      for (let attempt = 0; attempt < retries; attempt += 1) {
        const loaded = await loadRow();
        if (loaded.error) return loaded;
        const next = await mutator(loaded.store);
        if (!next || next.skip) return next ?? { store: loaded.store };
        if (next.error && !next.store) return next;
        const intended = normalizeFeed(next.store);
        const saved = await saveRow(intended, loaded.version, loaded.store);
        if (saved.ok) {
          const checked = await loadRow();
          if (checked.error) return checked;
          if (!nestedKept(intended, checked.store)) return unavailable('nested');
          const post = next.post ? checked.store.posts.find((item) => item.id === next.post.id) ?? next.post : next.post;
          return { ...next, store: checked.store, post };
        }
        if (saved.error) return saved.error;
        last = saved;
        await wait(25 * (attempt + 1));
      }
      return last?.error ?? unavailable('conflict');
    },
  };
}
