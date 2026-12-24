import { LOGIN_REQUIRED } from '@/lib/loginGate';
import { uploadMedia } from '@/lib/feed';
import { authHeaders, getDemoId } from '@/lib/session';

const SHELF_KEY = 'unica-sticker-shelf';

export type SavedSticker = {
  id: string;
  url: string;
  createdAt: string;
  uses?: number;
  priority?: number;
  usedAt?: string;
};

export function orderedStickers(items: SavedSticker[]) {
  return [...items].sort((a, b) =>
    (b.priority ?? 0) - (a.priority ?? 0)
    || (b.uses ?? 0) - (a.uses ?? 0)
    || String(b.usedAt ?? '').localeCompare(String(a.usedAt ?? ''))
    || String(b.createdAt).localeCompare(String(a.createdAt)));
}

function demoHeaders(): Record<string, string> {
  return LOGIN_REQUIRED ? {} : { 'x-unica-demo': getDemoId() };
}

async function readJson(response: Response) {
  return response.json().catch(() => ({})) as Promise<{ error?: string; stickers?: SavedSticker[]; sticker?: SavedSticker; gifs?: SavedGif[]; gif?: SavedGif }>;
}

export type SavedGif = {
  id: string;
  title: string;
  url: string;
  createdAt: string;
};

export async function listLibrary() {
  const response = await fetch('/api/stickers', { credentials: 'include', headers: { ...authHeaders(), ...demoHeaders() } });
  const body = await readJson(response);
  if (!response.ok) throw new Error(body.error || 'unavailable');
  return {
    stickers: Array.isArray(body.stickers) ? body.stickers : [],
    gifs: Array.isArray(body.gifs) ? body.gifs : [],
  };
}

function stickerId(url: string) {
  return /^\/api\/stickers\/(stk-[a-f0-9]{16})$/.exec(url)?.[1] ?? '';
}

async function fileBase64(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

async function postSticker(body: Record<string, string>) {
  const response = await fetch('/api/stickers', {
    method: 'POST',
    credentials: 'include',
    headers: { ...authHeaders(), ...demoHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const payload = await readJson(response);
  if (!response.ok) throw new Error(payload.error || 'file');
  return payload;
}

async function persistShelfItem(item: SavedSticker) {
  const id = stickerId(item.url);
  if (id) {
    const payload = await postSticker({ source: id });
    return payload.sticker ? { ...item, ...payload.sticker } : item;
  }
  const response = await fetch(item.url, { credentials: 'include' });
  if (!response.ok) throw new Error('file');
  const blob = await response.blob();
  if (blob.size < 32) throw new Error('file');
  const file = new File([blob], 'figurinha.png', { type: blob.type || 'image/png' });
  const payload = await postSticker({ data: await fileBase64(file) });
  if (!payload.sticker?.url) throw new Error('file');
  await keepStickerFile(payload.sticker.url, file);
  return { ...item, ...payload.sticker };
}

async function syncShelf(remote: SavedSticker[], local: SavedSticker[]) {
  const missing = local.filter((item) => !remote.some((entry) => entry.url === item.url || entry.id === item.id));
  const restored: SavedSticker[] = [];
  for (const item of missing) {
    try {
      restored.push(await persistShelfItem(item));
    } catch {
      restored.push(item);
    }
  }
  return orderedStickers([...remote, ...restored]);
}

export async function listStickers() {
  const local = readShelf();
  try {
    const response = await fetch('/api/stickers', { credentials: 'include', headers: { ...authHeaders(), ...demoHeaders() } });
    const body = await readJson(response);
    if (!response.ok) throw new Error(body.error || 'unavailable');
    const remote = Array.isArray(body.stickers) ? body.stickers : [];
    const merged = await syncShelf(remote, local);
    writeShelf(merged);
    return merged;
  } catch {
    publishLibrary(local);
    return local;
  }
}

function readShelf(): SavedSticker[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(SHELF_KEY) ?? '[]') as SavedSticker[];
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.url === 'string' && typeof item.id === 'string') : [];
  } catch {
    return [];
  }
}

function writeShelf(items: SavedSticker[]) {
  const next = orderedStickers(items).slice(0, 40);
  localStorage.setItem(SHELF_KEY, JSON.stringify(next));
  libraryVersion += 1;
  publishLibrary(next);
  return next;
}

export async function saveSticker(file: File) {
  const current = readShelf();
  if (current.length >= 40) throw new Error('limit');
  try {
    const payload = await postSticker({ data: await fileBase64(file) });
    if (!payload.sticker?.url) throw new Error('file');
    const sticker: SavedSticker = { ...payload.sticker, uses: 0, priority: Date.now(), usedAt: new Date().toISOString() };
    await keepStickerFile(sticker.url, file);
    writeShelf([sticker, ...readShelf().filter((item) => item.url !== sticker.url)]);
    return sticker;
  } catch (error) {
    if (error instanceof Error && error.message === 'limit') throw error;
    if (error instanceof Error && error.message === 'unavailable') {
      const sticker: SavedSticker = {
        id: `local-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
        url: URL.createObjectURL(file),
        createdAt: new Date().toISOString(),
        uses: 0,
        priority: Date.now(),
        usedAt: new Date().toISOString(),
      };
      writeShelf([sticker, ...readShelf().filter((item) => item.url !== sticker.url)]);
      return sticker;
    }
    const uploaded = await uploadMedia(file);
    if (!uploaded.url) throw new Error('file');
    const sticker: SavedSticker = {
      id: `local-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      url: uploaded.url,
      createdAt: new Date().toISOString(),
      uses: 0,
      priority: Date.now(),
      usedAt: new Date().toISOString(),
    };
    await keepStickerFile(sticker.url, file);
    writeShelf([sticker, ...readShelf().filter((item) => item.url !== sticker.url)]);
    return sticker;
  }
}

let libraryItems: SavedSticker[] | null = null;
let libraryVersion = 0;
const libraryListeners = new Set<(items: SavedSticker[]) => void>();

function publishLibrary(items: SavedSticker[]) {
  libraryItems = items;
  libraryListeners.forEach((listener) => listener(items));
}

export function subscribeStickerLibrary(listener: (items: SavedSticker[]) => void) {
  libraryListeners.add(listener);
  if (libraryItems) listener(libraryItems);
  return () => {
    libraryListeners.delete(listener);
  };
}

const savedUrls = new Set<string>();
const addedUrls = new Set<string>();
const removedUrls = new Set<string>();
let savedLoad: Promise<void> | null = null;

function rememberSticker(url: string, saved: boolean) {
  if (saved) {
    removedUrls.delete(url);
    addedUrls.add(url);
    savedUrls.add(url);
    return;
  }
  addedUrls.delete(url);
  removedUrls.add(url);
  savedUrls.delete(url);
}

function loadSavedStickers() {
  if (!savedLoad) {
    savedLoad = listStickers().then((items) => {
      savedUrls.clear();
      items.forEach((item) => savedUrls.add(item.url));
      addedUrls.forEach((url) => savedUrls.add(url));
      removedUrls.forEach((url) => savedUrls.delete(url));
    }).catch((error: unknown) => {
      savedLoad = null;
      throw error;
    });
  }
  return savedLoad;
}

export function stickerIsSaved(url: string) {
  return loadSavedStickers().then(() => savedUrls.has(url));
}

export async function keepSticker(url: string) {
  if (!url) throw new Error('file');
  const current = readShelf();
  if (current.length >= 40 && !current.some((item) => item.url === url)) throw new Error('limit');
  const id = stickerId(url);
  let sticker: SavedSticker = current.find((item) => item.url === url) ?? {
    id: id || `local-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    url,
    createdAt: new Date().toISOString(),
  };
  try {
    const saved = await persistShelfItem(sticker);
    if (saved?.url) sticker = { ...sticker, ...saved };
  } catch {
    /* a prateleira local segura a figurinha se o servidor ainda não tiver a cópia */
  }
  writeShelf([sticker, ...readShelf().filter((item) => item.url !== url)]);
  rememberSticker(url, true);
  return sticker;
}

async function touchSticker(field: 'use' | 'priority', url: string) {
  const id = stickerId(url);
  if (id) {
    const payload = await postSticker(field === 'use' ? { use: id } : { priority: id });
    if (payload.sticker) writeShelf(readShelf().map((item) => (item.url === url ? { ...item, ...payload.sticker } : item)));
    return payload.sticker ?? readShelf().find((item) => item.url === url)!;
  }
  const current = readShelf();
  const found = current.find((item) => item.url === url);
  if (!found) throw new Error('missing');
  const sticker: SavedSticker = {
    ...found,
    uses: field === 'use' ? (found.uses ?? 0) + 1 : found.uses,
    priority: field === 'priority' ? Date.now() : found.priority,
    usedAt: new Date().toISOString(),
  };
  writeShelf(current.map((item) => (item.url === url ? sticker : item)));
  return sticker;
}

export function useSticker(url: string) {
  return touchSticker('use', url);
}

export function prioritizeSticker(url: string) {
  return touchSticker('priority', url);
}

export async function forgetSticker(url: string) {
  const id = stickerId(url);
  if (id) await postSticker({ forget: id }).catch(() => undefined);
  await dropStickerFile(url);
  writeShelf(readShelf().filter((item) => item.url !== url));
  rememberSticker(url, false);
}

const FILE_DB = 'unica-sticker-files';
const FILE_STORE = 'files';

function fileKey(url: string) {
  return /^\/api\/(?:stickers|uploads)\/((?:stk|up)-[a-f0-9]{16})$/.exec(url)?.[1] ?? '';
}

function openFiles() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(FILE_DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(FILE_STORE)) db.createObjectStore(FILE_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('file'));
  });
}

export async function keepStickerFile(url: string, file: Blob) {
  const key = fileKey(url);
  if (!key || file.size < 32) return;
  try {
    const db = await openFiles();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(FILE_STORE, 'readwrite');
      tx.objectStore(FILE_STORE).put(file, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('file'));
    });
    db.close();
  } catch {
    /* a cópia local é só reserva; a figurinha continua no servidor */
  }
}

export async function stickerFileUrl(url: string) {
  const key = fileKey(url);
  if (!key) return '';
  const db = await openFiles();
  const file = await new Promise<Blob | null>((resolve, reject) => {
    const tx = db.transaction(FILE_STORE, 'readonly');
    const request = tx.objectStore(FILE_STORE).get(key);
    request.onsuccess = () => resolve(request.result instanceof Blob ? request.result : null);
    request.onerror = () => reject(request.error ?? new Error('file'));
  });
  db.close();
  return file && file.size > 32 ? URL.createObjectURL(file) : '';
}

async function dropStickerFile(url: string) {
  const key = fileKey(url);
  if (!key) return;
  const db = await openFiles().catch(() => null);
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(FILE_STORE, 'readwrite');
    tx.objectStore(FILE_STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
  db.close();
}

async function hasStickerFile(url: string) {
  const key = fileKey(url);
  if (!key) return false;
  const db = await openFiles();
  const found = await new Promise<boolean>((resolve, reject) => {
    const request = db.transaction(FILE_STORE, 'readonly').objectStore(FILE_STORE).get(key);
    request.onsuccess = () => resolve(request.result instanceof Blob && request.result.size > 32);
    request.onerror = () => reject(request.error ?? new Error('file'));
  });
  db.close();
  return found;
}

export async function cacheStickerUrl(url: string) {
  if (await hasStickerFile(url)) return;
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) return;
  const blob = await response.blob();
  if (blob.size < 1000 || !blob.type.startsWith('image/')) return;
  await keepStickerFile(url, blob);
}

export async function saveGif(url: string, title: string) {
  const response = await fetch('/api/stickers', {
    method: 'POST',
    credentials: 'include',
    headers: { ...authHeaders(), ...demoHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ gif: url, title }),
  });
  const body = await readJson(response);
  if (!response.ok || !body.gif) throw new Error(body.error || 'unavailable');
  return body.gif;
}
