const COLOR_KEY = 'unica-platform-color';
const PHOTO_KEY = 'unica-profile-photo';
const HEX = /^#[0-9a-fA-F]{6}$/;

export function storedColor() {
  try {
    const value = localStorage.getItem(COLOR_KEY) ?? '';
    return HEX.test(value) ? value : '';
  } catch {
    return '';
  }
}

export function applyStoredAppearance() {
  const color = storedColor();
  if (!color) return;
  const root = document.documentElement;
  root.style.setProperty('--unica-brand', color);
  root.style.setProperty('--unica-rail', color);
  root.style.setProperty('--primary', color);
  root.style.setProperty('--ds-purple', color);
  root.style.setProperty('--ring', color);
  root.style.setProperty('--sidebar-primary', color);
}

export function setPlatformColor(color: string) {
  if (!HEX.test(color)) return;
  localStorage.setItem(COLOR_KEY, color);
  applyStoredAppearance();
}

const photoListeners = new Set<() => void>();

export function subscribeProfilePhoto(listener: () => void) {
  photoListeners.add(listener);
  return () => {
    photoListeners.delete(listener);
  };
}

export function profilePhoto() {
  try {
    const value = localStorage.getItem(PHOTO_KEY) ?? '';
    return value.startsWith('data:image/') || value.startsWith('/api/') || value.startsWith('https://') ? value : '';
  } catch {
    return '';
  }
}

export function setProfilePhoto(value: string) {
  if (value && !value.startsWith('data:image/') && !value.startsWith('/api/') && !value.startsWith('https://')) return;
  if (value) localStorage.setItem(PHOTO_KEY, value);
  else localStorage.removeItem(PHOTO_KEY);
  photoListeners.forEach((listener) => listener());
}

export async function restoreProfilePhoto(userId: string) {
  if (!userId) return;
  try {
    const response = await fetch('/api/profile-photos', { credentials: 'include', headers: { 'Content-Type': 'application/json' } });
    if (!response.ok) return;
    const data = await response.json() as { photos?: Record<string, string> };
    const remote = typeof data.photos?.[userId] === 'string' ? data.photos[userId] : '';
    if (remote) {
      setProfilePhoto(remote);
      return;
    }
    const local = profilePhoto();
    if (!local || local.startsWith('data:image/')) return;
    await fetch('/api/profile-photo', {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: local }),
    });
  } catch {
    /* a foto local continua até a próxima leitura */
  }
}
