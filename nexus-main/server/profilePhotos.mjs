import { readDocument, writeDurableDocument } from './durable.mjs';

const PHOTO_URL = /^(?:\/api\/(?:uploads|photos)\/up-[a-f0-9]{16}|https:\/\/[^\s]+)$/;

function photosFrom(payload) {
  const source = payload?.photos && typeof payload.photos === 'object' ? payload.photos : {};
  const photos = {};
  for (const [id, url] of Object.entries(source)) {
    if (typeof id === 'string' && typeof url === 'string' && PHOTO_URL.test(url)) photos[id] = url;
  }
  return photos;
}

export function readProfilePhotos() {
  return {};
}

export function liveAvatar(photos, userId, stored) {
  if (userId && photos[userId]) return photos[userId];
  return stored || '';
}

export async function hydrateProfilePhotos() {
  const remote = await readDocument('profile-photos');
  if (!remote?.ok) return {};
  return photosFrom(remote.payload);
}

export async function saveProfilePhoto(_dir, userId, url) {
  const photos = await hydrateProfilePhotos();
  if (url) {
    if (!PHOTO_URL.test(url)) return null;
    photos[userId] = url;
  } else {
    delete photos[userId];
  }
  const saved = await writeDurableDocument('profile-photos', { photos });
  if (!saved) return null;
  return photos;
}
