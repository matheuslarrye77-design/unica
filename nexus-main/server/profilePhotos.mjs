import fs from 'node:fs';
import path from 'node:path';
import { readDocument, writeDurableDocument } from './durable.mjs';
import { supabaseConfigError } from './auth/supabaseStore.mjs';

const FILE = 'profile-photos.json';
const PHOTO_URL = /^(?:\/api\/(?:uploads|photos)\/up-[a-f0-9]{16}|https:\/\/[^\s]+)$/;

export function readProfilePhotos(dir) {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(dir, FILE), 'utf8'));
    const source = parsed?.photos && typeof parsed.photos === 'object' ? parsed.photos : {};
    const photos = {};
    for (const [id, url] of Object.entries(source)) {
      if (typeof id === 'string' && typeof url === 'string' && PHOTO_URL.test(url)) photos[id] = url;
    }
    return photos;
  } catch {
    return {};
  }
}

export function liveAvatar(photos, userId, stored) {
  if (userId && photos[userId]) return photos[userId];
  return stored || '';
}

export async function hydrateProfilePhotos(dir) {
  if (!process.env.VERCEL && supabaseConfigError()) return readProfilePhotos(dir);
  try {
    const remote = await readDocument('profile-photos');
    const photos = remote?.payload?.photos && typeof remote.payload.photos === 'object' ? remote.payload.photos : null;
    if (photos) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, FILE), JSON.stringify({ photos }, null, 2));
    }
  } catch {
    /* a foto local segue valendo até a próxima leitura */
  }
  return readProfilePhotos(dir);
}

export async function saveProfilePhoto(dir, userId, url) {
  const photos = readProfilePhotos(dir);
  if (url) {
    if (!PHOTO_URL.test(url)) return null;
    photos[userId] = url;
  } else {
    delete photos[userId];
  }
  const payload = { photos };
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, FILE), JSON.stringify(payload, null, 2));
  if (process.env.VERCEL || !supabaseConfigError()) {
    const saved = await writeDurableDocument('profile-photos', payload);
    if (!saved) return null;
  }
  return photos;
}
