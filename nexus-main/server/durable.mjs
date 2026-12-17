import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { serverSecretKey, supabaseConfigError } from './auth/supabaseStore.mjs';

const FILES = [
  ['institution', 'institution.json'],
  ['celebrations', 'celebrations.json'],
  ['events', 'events.json'],
  ['journal', 'journal.json'],
  ['feedbacks', 'feedbacks.json'],
  ['birthday-cards', 'birthday-cards.json'],
  ['roster', 'roster.json'],
];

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

async function fetchBlob(pathname) {
  const token = blobToken();
  const storeId = activeStoreId();
  if (!token || !storeId) return { ok: false, status: 0, bytes: null, type: '' };
  try {
    const response = await fetch(`https://${storeId}.private.blob.vercel-storage.com/${pathname}`, {
      headers: blobHeaders(token, storeId),
    });
    if (response.status === 404) return { ok: true, status: 404, bytes: null, type: '' };
    if (!response.ok) {
      console.error('[unica] document read', response.status);
      return { ok: false, status: response.status, bytes: null, type: '' };
    }
    return {
      ok: true,
      status: 200,
      bytes: Buffer.from(await response.arrayBuffer()),
      type: response.headers.get('content-type') || '',
    };
  } catch {
    console.error('[unica] document read', 'network');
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

function preferPost(local, remote) {
  const localTime = timeOf(local);
  const remoteTime = timeOf(remote);
  if (localTime !== remoteTime) return localTime > remoteTime ? local : remote;
  return richness(local) >= richness(remote) ? local : remote;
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
  });
}

async function readSupabaseDocument(id) {
  if (!process.env.SUPABASE_URL || !serverSecretKey()) return { ok: false, payload: null };
  try {
    const { data, error } = await supabaseClient().from('unica_documents').select('payload').eq('id', id).maybeSingle();
    if (error) {
      console.error('[unica] document read', error.code || 'unknown');
      return { ok: false, payload: null };
    }
    return { ok: true, payload: data?.payload ?? null };
  } catch {
    console.error('[unica] document read', 'network');
    return { ok: false, payload: null };
  }
}

export async function readDocument(id) {
  if (!blobToken()) return readSupabaseDocument(id);
  const blob = await readBlob(id);
  if (id !== 'feed') {
    if (blob.ok && blob.payload) return blob;
    const backup = await readSupabaseDocument(id);
    if (backup.ok && backup.payload) return { ok: true, payload: backup.payload };
    return blob.ok ? blob : backup;
  }
  const backup = await readSupabaseDocument(id);
  if (blob.payload && backup.payload) return { ok: true, payload: mergeFeed(backup.payload, blob.payload) };
  if (blob.ok && blob.payload) return blob;
  if (backup.ok && backup.payload) return { ok: true, payload: backup.payload };
  return blob;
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

async function writeSupabaseDocument(id, payload) {
  if (supabaseConfigError()) return false;
  try {
    const { error } = await supabaseClient().from('unica_documents').upsert({ id, payload, updated_at: new Date().toISOString() });
    if (error) {
      console.error('[unica] document write', error.code || 'unknown');
      return false;
    }
    return true;
  } catch {
    console.error('[unica] document write', 'network');
    return false;
  }
}

async function writeDocument(id, payload) {
  const blobOk = blobToken() ? await writeBlob(id, payload) : false;
  const supabaseOk = await writeSupabaseDocument(id, payload);
  if (blobToken()) return blobOk || supabaseOk;
  return supabaseOk;
}

export async function commitDocument(id, payload) {
  if (!blobToken() && supabaseConfigError()) return false;
  return writeDocument(id, payload);
}

async function writeRaw(pathname, body, contentType) {
  const token = blobToken();
  const storeId = activeStoreId();
  if (!token || !storeId) return false;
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
    });
    if (!response.ok) {
      console.error('[unica] document write', response.status);
      return false;
    }
    return true;
  } catch {
    console.error('[unica] document write', 'network');
    return false;
  }
}

async function writeBlob(id, payload) {
  return writeRaw(`unica/${id}.json`, JSON.stringify(payload), 'application/json');
}

const STICKER_FILE = /^stk-[a-f0-9]{16}$/;

export async function readStickerLibrary() {
  if (!blobToken()) return { mode: 'local', ok: true, items: null, gifs: null };
  const remote = await readBlob('stickers');
  return {
    mode: 'blob',
    ok: remote.ok,
    items: Array.isArray(remote.payload?.items) ? remote.payload.items : [],
    gifs: Array.isArray(remote.payload?.gifs) ? remote.payload.gifs : [],
  };
}

export async function writeStickerLibrary(items, gifs = []) {
  if (!blobToken()) return { mode: 'local', ok: true };
  return { mode: 'blob', ok: await writeBlob('stickers', { items, gifs }) };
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
    const db = supabaseClient();
    await db.storage.createBucket(MURAL_BUCKET, { public: false, fileSizeLimit: '209715200' }).catch(() => undefined);
    const file = await db.storage.from(MURAL_BUCKET).upload(`stickers/${id}`, mediaBytes(bytes), { contentType, upsert: true });
    if (file.error) {
      console.error('[unica] sticker write', file.error.message || 'supabase');
      return false;
    }
    return true;
  } catch {
    console.error('[unica] sticker write', 'network');
    return false;
  }
}

async function readSupabaseSticker(id) {
  if (!STICKER_FILE.test(id) || supabaseConfigError()) return null;
  try {
    const db = supabaseClient();
    const file = await db.storage.from(MURAL_BUCKET).download(`stickers/${id}`);
    if (file.error || !file.data) return null;
    return { bytes: Buffer.from(await file.data.arrayBuffer()), type: file.data.type || '' };
  } catch {
    return null;
  }
}

export async function readStickerFile(id) {
  if (!STICKER_FILE.test(id)) return { ok: false, bytes: null, type: '' };
  const options = [];
  if (blobToken()) {
    const file = await getPrivate(`unica/stickers/${id}`);
    if (file?.bytes?.length && looksLikeImage(file.bytes)) options.push(file);
  }
  const stored = await readSupabaseSticker(id);
  if (stored?.bytes?.length && looksLikeImage(stored.bytes)) options.push({ bytes: stored.bytes, type: stored.type || '' });
  options.sort((a, b) => b.bytes.length - a.bytes.length);
  const best = options[0];
  if (!best) return { mode: 'local', ok: false, bytes: null, type: '' };
  return { mode: 'blob', ok: true, bytes: best.bytes, type: best.type || '' };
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
  const stored = await writeSupabaseSticker(id, bytes, contentType);
  if (!blobToken()) return stored;
  const file = await putPrivate(`unica/stickers/${id}`, bytes, contentType);
  return Boolean(file || stored);
}

const UPLOAD_FILE = /^up-[a-f0-9]{16}$/;

const MURAL_BUCKET = 'unica-mural';

async function writeSupabaseUpload(id, bytes, contentType, meta) {
  if (!UPLOAD_FILE.test(id) || supabaseConfigError()) return false;
  try {
    const db = supabaseClient();
    await db.storage.createBucket(MURAL_BUCKET, { public: false, fileSizeLimit: '209715200' }).catch(() => undefined);
    const payload = mediaBytes(bytes);
    const file = await db.storage.from(MURAL_BUCKET).upload(`uploads/${id}`, payload, { contentType, upsert: true });
    const info = await db.storage.from(MURAL_BUCKET).upload(`uploads/${id}.json`, mediaBytes(Buffer.from(JSON.stringify({
      name: String(meta?.name || 'arquivo').slice(0, 180),
      mime: contentType,
      size: payload.length,
    }))), { contentType: 'application/json', upsert: true });
    if (file.error) {
      console.error('[unica] media write', file.error.message || 'supabase');
      return false;
    }
    if (info.error) console.error('[unica] media write', info.error.message || 'meta');
    return true;
  } catch {
    console.error('[unica] media write', 'network');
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
    data: Buffer.from(bytes).toString('base64'),
  };
}

export async function writeUploadFile(id, bytes, contentType, meta) {
  if (!UPLOAD_FILE.test(id)) return false;
  const hasSupabase = !supabaseConfigError();
  const hasBlob = Boolean(blobToken());
  if (!hasSupabase && !hasBlob) return true;
  const payload = Buffer.from(bytes);
  const stored = hasSupabase ? await writeSupabaseUpload(id, payload, contentType, meta) : false;
  const file = hasBlob ? await putPrivate(`unica/uploads/${id}`, payload, contentType) : false;
  if (file) {
    await putPrivate(`unica/uploads/${id}.json`, Buffer.from(JSON.stringify({ name: String(meta?.name || 'arquivo').slice(0, 180), mime: contentType, size: payload.length })), 'application/json');
    return true;
  }
  if (stored) return true;
  if (payload.length > 5_500_000) return false;
  const record = uploadRecord(id, payload, contentType, meta);
  if (hasBlob && await writeRaw(`unica/media/${id}.json`, JSON.stringify(record), 'application/json')) return true;
  if (!hasSupabase) return false;
  return writeSupabaseDocument(`media-${id}`, record);
}

export async function readUploadFile(id) {
  if (!UPLOAD_FILE.test(id)) return null;
  const stored = await readSupabaseUpload(id);
  let remote = null;
  if (blobToken()) {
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
      remote = { bytes: file.bytes, mime, name };
    }
    if (!remote) {
      const packed = await fetchBlob(`unica/media/${id}.json`);
      if (packed.ok && packed.bytes?.length) {
        try {
          const meta = JSON.parse(packed.bytes.toString('utf8'));
          if (typeof meta.data === 'string' && meta.data) {
            remote = { bytes: Buffer.from(meta.data, 'base64'), mime: String(meta.mime || 'application/octet-stream'), name: String(meta.name || 'arquivo') };
          }
        } catch {
          remote = null;
        }
      }
    }
  }
  if (!remote) {
    const doc = await readSupabaseDocument(`media-${id}`);
    const data = doc.payload && typeof doc.payload === 'object' ? doc.payload.data : '';
    if (doc.ok && typeof data === 'string' && data) {
      remote = { bytes: Buffer.from(data, 'base64'), mime: String(doc.payload.mime || 'application/octet-stream'), name: String(doc.payload.name || 'arquivo') };
    }
  }
  if (remote && stored) return remote.bytes.length >= stored.bytes.length ? remote : stored;
  return remote || stored;
}

export async function openDocuments(dir) {
  const ready = new Set();
  const missing = new Set();
  const snapshot = new Map();
  if (!blobToken() && supabaseConfigError()) {
    return { async flush() {} };
  }
  for (const [id, file] of FILES) {
    const remote = await readDocument(id);
    if (!remote.ok) continue;
    if (!remote.payload) {
      missing.add(id);
      continue;
    }
    const local = readJson(path.join(dir, file));
    const payload = id === 'feed'
      ? mergeFeed({
        ...(local && typeof local === 'object' ? local : {}),
        deletedIds: [],
        deletedRepostIds: [],
      }, remote.payload)
      : remote.payload;
    fs.mkdirSync(dir, { recursive: true });
    const full = path.join(dir, file);
    fs.writeFileSync(full, JSON.stringify(payload));
    ready.add(id);
  }
  for (const [id, file] of FILES) {
    const full = path.join(dir, file);
    snapshot.set(id, fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '');
  }
  return {
    async flush() {
      for (const [id, file] of FILES) {
        const full = path.join(dir, file);
        if (!fs.existsSync(full)) continue;
        const text = fs.readFileSync(full, 'utf8');
        if (text === snapshot.get(id) && !missing.has(id)) continue;
        const local = readJson(full);
        if (!local) continue;
        const remote = await readDocument(id);
        if (!remote.ok) continue;
        if (id !== 'feed' && remote.payload && !ready.has(id)) continue;
        let payload = id === 'feed' ? mergeFeed(local, remote.payload) : local;
        let saved = await writeDocument(id, payload);
        if (saved && id === 'feed') {
          const again = await readDocument(id);
          if (again.ok && again.payload) {
            const joined = mergeFeed(payload, again.payload);
            const before = new Set(payload.posts.map((post) => post.id));
            const after = joined.posts.map((post) => post.id);
            if (before.size !== after.length || after.some((postId) => !before.has(postId)) || joined.deletedIds.length !== payload.deletedIds.length) {
              payload = joined;
              saved = await writeDocument(id, payload);
            }
          }
          if (saved) fs.writeFileSync(full, JSON.stringify(payload));
        }
      }
    },
  };
}
