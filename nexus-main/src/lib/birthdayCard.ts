import { LOGIN_REQUIRED } from '@/lib/loginGate';
import { authHeaders, getDemoId } from '@/lib/session';

export type BirthdaySticker = {
  id: string;
  personId: string;
  stickerId: string;
  x: number;
  y: number;
  width: number;
  rotation: number;
  flip?: boolean;
  message: string;
  open: boolean;
  authorId: string;
  authorName: string;
};

export type TextStyle = {
  font: string;
  effect: string;
  color: string;
  size: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  align: 'left' | 'center' | 'right';
  upper: boolean;
  tracking: number;
  shadow: boolean;
  outline: boolean;
  opacity: number;
  glyph: 'none' | 'heart' | 'star' | 'spark';
  rotation: number;
  flip: boolean;
};

export type BirthdayText = {
  id: string;
  personId: string;
  body: string;
  x: number;
  y: number;
  authorId: string;
  authorName: string;
} & TextStyle;

export type BirthdayMark = {
  id: string;
  personId: string;
  kind: 'heart' | 'star' | 'spark';
  color: string;
  x: number;
  y: number;
  size: number;
  rotation: number;
  flip?: boolean;
  authorId: string;
  authorName: string;
};

export type BirthdayCardPayload = {
  stickers: BirthdaySticker[];
  texts: BirthdayText[];
  marks: BirthdayMark[];
  color: string;
  year: number;
  viewer: { id: string; unlimited: boolean };
  mine: { id: string; personId: string } | null;
};

const cardCache = new Map<string, BirthdayCardPayload>();
const cardPending = new Map<string, Promise<BirthdayCardPayload>>();

function headers(): Record<string, string> {
  const demo: Record<string, string> = LOGIN_REQUIRED ? {} : { 'x-unica-demo': getDemoId() };
  return { ...authHeaders(), ...demo, 'Content-Type': 'application/json' };
}

function rememberCard(personId: string, payload: BirthdayCardPayload) {
  cardCache.set(personId, payload);
  for (const sticker of payload.stickers) {
    const src = /^stk-[a-f0-9]{16}$/.test(sticker.stickerId) ? `/api/stickers/${sticker.stickerId}` : '';
    if (!src || typeof Image === 'undefined') continue;
    const image = new Image();
    image.decoding = 'async';
    image.src = src;
  }
  return payload;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, credentials: 'include', headers: { ...headers(), ...init?.headers } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(body.error ?? response.status));
  return body as T;
}

export function peekBirthdayCard(personId: string, year?: number) {
  const cached = cardCache.get(personId) ?? null;
  if (!cached) return null;
  if (year && cached.year && cached.year !== year) return null;
  return cached;
}

export function saveBirthdayColor(personId: string, color: string) {
  return request<{ color: string }>('/api/birthday-card/color', { method: 'POST', body: JSON.stringify({ personId, color }) }).then((saved) => {
    const current = cardCache.get(personId);
    if (current) cardCache.set(personId, { ...current, color: saved.color });
    return saved;
  });
}

export function loadBirthdayCard(personId: string) {
  const pending = cardPending.get(personId);
  if (pending) return pending;
  const job = request<BirthdayCardPayload>(`/api/birthday-card?personId=${encodeURIComponent(personId)}`)
    .then((payload) => rememberCard(personId, payload))
    .finally(() => { cardPending.delete(personId); });
  cardPending.set(personId, job);
  return job;
}

export function placeBirthdaySticker(draft: { personId: string; stickerId: string; x: number; y: number; width: number; rotation: number; flip?: boolean; message: string }) {
  return request<{ sticker: BirthdaySticker; mine: { id: string; personId: string } }>('/api/birthday-card', { method: 'POST', body: JSON.stringify(draft) });
}

export function updateBirthdaySticker(id: string, patch: Partial<Pick<BirthdaySticker, 'x' | 'y' | 'width' | 'rotation' | 'flip' | 'message' | 'open'>>) {
  return request<{ sticker: BirthdaySticker }>(`/api/birthday-card/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
}

export function deleteBirthdaySticker(id: string) {
  return request<{ mine: { id: string; personId: string } | null }>(`/api/birthday-card/${id}`, { method: 'DELETE' });
}

export function placeBirthdayText(draft: { personId: string; body: string; x: number; y: number } & TextStyle) {
  return request<{ text: BirthdayText }>('/api/birthday-card/text', { method: 'POST', body: JSON.stringify(draft) });
}

export function updateBirthdayText(id: string, patch: Partial<Pick<BirthdayText, 'body' | 'x' | 'y'> & TextStyle>) {
  return request<{ text: BirthdayText }>(`/api/birthday-card/text/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
}

export function deleteBirthdayText(id: string) {
  return request<{ ok: boolean }>(`/api/birthday-card/text/${id}`, { method: 'DELETE' });
}

export function placeBirthdayMark(draft: { personId: string; kind: BirthdayMark['kind']; color: string; x: number; y: number; size: number; rotation?: number; flip?: boolean }) {
  return request<{ mark: BirthdayMark }>('/api/birthday-card/mark', { method: 'POST', body: JSON.stringify(draft) });
}

export function updateBirthdayMark(id: string, patch: Partial<Pick<BirthdayMark, 'kind' | 'color' | 'x' | 'y' | 'size' | 'rotation' | 'flip'>>) {
  return request<{ mark: BirthdayMark }>(`/api/birthday-card/mark/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
}

export function deleteBirthdayMark(id: string) {
  return request<{ ok: boolean }>(`/api/birthday-card/mark/${id}`, { method: 'DELETE' });
}
