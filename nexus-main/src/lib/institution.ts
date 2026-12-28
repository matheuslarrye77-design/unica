import { currentUser, employees, type Employee } from '@/data/mockData';
import { LOGIN_REQUIRED } from '@/lib/loginGate';
import { actor, getDemoId, useDemoProfile } from '@/lib/session';
import { useSyncExternalStore } from 'react';

export type PolicyMode = 'leadership' | 'selected' | 'everyone';

export type Policy = { mode: PolicyMode; userIds: string[] };

export type CalendarTheme = 'padrao' | 'halloween' | 'natal' | 'junina' | 'anonovo';

export type InstitutionSettings = {
  muralEnabled: boolean;
  recognition: Policy;
  documents: Policy;
  calendar: { theme: CalendarTheme; wallpaperVersion: number };
};

export type SuggestionStatus = 'novo' | 'analise' | 'respondido';

export type SuggestionAttachment = {
  kind: 'image' | 'video' | 'audio' | 'document' | 'sticker' | 'gif';
  url: string;
  name?: string;
};

export type SuggestionBlock =
  | { type: 'text'; text: string }
  | { type: SuggestionAttachment['kind']; url: string; name?: string };

export type SuggestionReply = {
  id: string;
  authorName: string | null;
  text: string;
  createdAt: string;
  attachments?: SuggestionAttachment[];
  blocks?: SuggestionBlock[];
};

export type FeedbackItem = {
  id: string;
  destination: 'lideranca' | 'plataforma';
  type: 'feedback' | 'sugestao';
  title: string;
  message: string;
  images?: SuggestionAttachment[];
  blocks?: SuggestionBlock[];
  anonymous: boolean;
  authorId?: string | null;
  mine?: boolean;
  authorName: string | null;
  createdAt: string;
  status: SuggestionStatus;
  replies: SuggestionReply[];
};

type Snapshot = {
  ready: boolean;
  settings: InstitutionSettings;
  hasWallpaper: boolean;
  moods: Record<string, string>;
  people: Record<string, { ramal?: string; birthDate?: string; onboarded?: boolean; subsetor?: string; notifs?: Record<string, boolean> }>;
};

const DEFAULTS: InstitutionSettings = {
  muralEnabled: true,
  recognition: { mode: 'everyone', userIds: [] },
  documents: { mode: 'leadership', userIds: [] },
  calendar: { theme: 'padrao', wallpaperVersion: 0 },
};

let snapshot: Snapshot = {
  ready: false,
  settings: DEFAULTS,
  hasWallpaper: false,
  moods: {},
  people: {},
};

const listeners = new Set<() => void>();

function emit(next: Snapshot) {
  snapshot = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isLeader(user: { role: string; department?: string }) {
  return /admin|líder|lider|supervis|coordena|diret|vp\b|chief|head|gerente/i.test(user.role);
}

export { canDeleteAnySuggestion } from '@/lib/suggestionDelete';

export function allows(user: { id: string; role: string; department?: string }, policy: Policy) {
  if (policy.mode === 'everyone') return true;
  if (policy.mode === 'selected') return policy.userIds.includes(user.id);
  return isLeader(user);
}

function headers() {
  const base: Record<string, string> = { 'Content-Type': 'application/json' };
  if (!LOGIN_REQUIRED) base['x-unica-demo'] = getDemoId();
  return base;
}

const API_ERRORS: Record<string, string> = {
  forbidden: 'Você não tem permissão para esta ação.',
  message: 'Escreva a mensagem antes de enviar.',
  length: 'A mensagem pode ter no máximo 10.000 caracteres.',
  missing: 'Esta sugestão não está mais disponível.',
  unknown: 'Não foi possível identificar o seu perfil.',
  title: 'Informe um título para a sugestão.',
  status: 'Esse status não pode ser usado.',
  ramal: 'O ramal precisa ter de 3 a 6 números.',
  '401': 'Entre novamente para continuar.',
  '403': 'Você não tem permissão para esta ação.',
  '404': 'Não encontramos este item.',
  '500': 'O servidor não conseguiu salvar agora. Tente de novo.',
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, credentials: 'include', headers: { ...headers(), ...init?.headers } });
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: string };
    const code = String(body.error ?? response.status);
    throw new Error(API_ERRORS[code] ?? API_ERRORS[String(response.status)] ?? 'Não foi possível concluir. Tente de novo.');
  }
  return response.json() as Promise<T>;
}

function keepCompletedAccess(remote: Snapshot['people'], local: Snapshot['people']) {
  const next = { ...remote };
  for (const [id, person] of Object.entries(local)) {
    if (!person?.onboarded && !person?.birthDate) continue;
    const current = next[id] ?? {};
    next[id] = {
      ...current,
      ramal: current.ramal || person.ramal,
      birthDate: current.birthDate || person.birthDate,
      onboarded: Boolean(current.onboarded || person.onboarded),
    };
  }
  return next;
}

export function markFirstAccessDone(personId: string, birthDate: string) {
  if (!personId) return;
  const current = snapshot.people[personId] ?? {};
  emit({
    ...snapshot,
    ready: true,
    people: {
      ...snapshot.people,
      [personId]: { ...current, birthDate: current.birthDate || birthDate, onboarded: true },
    },
  });
}

export async function loadInstitution() {
  const [settings, moods, people] = await Promise.all([
    request<{ settings: InstitutionSettings; hasWallpaper: boolean }>('/api/settings'),
    request<{ moods: Record<string, string> }>('/api/moods'),
    request<{ people: Snapshot['people'] }>('/api/people'),
  ]);
  emit({
    ready: true,
    settings: settings.settings,
    hasWallpaper: settings.hasWallpaper,
    moods: moods.moods,
    people: keepCompletedAccess(people.people, snapshot.people),
  });
}

export function useInstitution() {
  const value = useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
  useDemoProfile();
  const user = actor();
  return {
    ...value,
    isLeader: isLeader(user),
    canRecognize: value.ready ? allows(user, value.settings.recognition) || isLeader(user) : isLeader(user),
    canUploadDocuments: value.ready ? allows(user, value.settings.documents) : isLeader(user),
    muralAvailable: !value.ready || value.settings.muralEnabled || isLeader(user),
  };
}

export async function saveSettings(settings: InstitutionSettings) {
  const saved = await request<{ settings: InstitutionSettings }>('/api/settings', { method: 'PUT', body: JSON.stringify(settings) });
  emit({ ...snapshot, ready: true, settings: saved.settings });
}

export async function saveWallpaper(dataUrl: string) {
  const saved = await request<{ settings: InstitutionSettings }>('/api/wallpaper', { method: 'PUT', body: JSON.stringify({ dataUrl }) });
  emit({ ...snapshot, settings: saved.settings, hasWallpaper: true });
}

export async function clearWallpaper() {
  const saved = await request<{ settings: InstitutionSettings }>('/api/wallpaper', { method: 'DELETE' });
  emit({ ...snapshot, settings: saved.settings, hasWallpaper: false });
}

export async function assertPermission(action: 'recognition' | 'documents') {
  await request(`/api/permissions/${action}`, { method: 'POST' });
}

const FEEDBACK_CACHE = 'unica-suggestions';
let feedbackCache: FeedbackItem[] | null = null;
let feedbackOwner = '';

function cacheKey() {
  return `${FEEDBACK_CACHE}:${actor().id || 'anon'}`;
}

function readFeedbackCache() {
  const owner = cacheKey();
  if (feedbackCache && feedbackOwner === owner) return feedbackCache;
  feedbackCache = null;
  feedbackOwner = owner;
  try {
    const parsed = JSON.parse(sessionStorage.getItem(owner) ?? 'null') as FeedbackItem[] | null;
    if (Array.isArray(parsed)) feedbackCache = parsed;
  } catch {
    feedbackCache = null;
  }
  return feedbackCache;
}

export function peekFeedback() {
  return readFeedbackCache();
}

export function rememberFeedback(items: FeedbackItem[]) {
  feedbackOwner = cacheKey();
  feedbackCache = items;
  try { sessionStorage.setItem(feedbackOwner, JSON.stringify(items)); } catch { /* a lista continua na memória */ }
  return items;
}

export function clearFeedbackCache() {
  feedbackCache = null;
  feedbackOwner = '';
  try {
    sessionStorage.removeItem(FEEDBACK_CACHE);
    for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
      const key = sessionStorage.key(index);
      if (key?.startsWith(`${FEEDBACK_CACHE}:`)) sessionStorage.removeItem(key);
    }
  } catch { /* a sessão segue sem a lista antiga */ }
}

export async function submitFeedback(input: { destination: FeedbackItem['destination']; type: FeedbackItem['type']; title: string; message: string; anonymous: boolean; images?: SuggestionAttachment[]; blocks?: SuggestionBlock[] }) {
  const saved = await request<{ feedback: FeedbackItem }>('/api/feedback', { method: 'POST', body: JSON.stringify(input) });
  if (feedbackCache) rememberFeedback([saved.feedback, ...feedbackCache.filter((item) => item.id !== saved.feedback.id)]);
  return saved;
}

export async function loadFeedback() {
  return request<{ feedback: FeedbackItem[] }>('/api/feedback');
}

export async function updateFeedbackStatus(id: string, status: FeedbackItem['status']) {
  return request<{ feedback: FeedbackItem }>(`/api/feedback/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
}

export async function deleteFeedback(id: string) {
  return request<{ ok: boolean }>(`/api/feedback/${id}`, { method: 'DELETE' });
}

export async function replyToFeedback(id: string, text: string, attachments: SuggestionAttachment[] = [], blocks: SuggestionBlock[] = []) {
  const saved = await request<{ feedback: FeedbackItem }>(`/api/feedback/${id}/replies`, { method: 'POST', body: JSON.stringify({ text, attachments, blocks }) });
  if (feedbackCache) rememberFeedback(feedbackCache.map((item) => (item.id === id ? saved.feedback : item)));
  return saved;
}

export async function refreshMoods() {
  const saved = await request<{ moods: Record<string, string> }>('/api/moods');
  emit({ ...snapshot, moods: saved.moods });
}

export async function saveMood(emoji: string) {
  const saved = await request<{ moods: Record<string, string> }>('/api/moods', { method: 'PUT', body: JSON.stringify({ emoji }) });
  emit({ ...snapshot, moods: saved.moods });
}

export async function saveBirthDate(personId: string, birthDate: string) {
  const saved = await request<{ people: Snapshot['people'] }>(`/api/people/${encodeURIComponent(personId)}`, { method: 'PUT', body: JSON.stringify({ birthDate }) });
  emit({ ...snapshot, people: saved.people });
}

export async function saveRamal(personId: string, ramal: string) {
  const saved = await request<{ people: Snapshot['people'] }>(`/api/people/${encodeURIComponent(personId)}`, { method: 'PUT', body: JSON.stringify({ ramal }) });
  emit({ ...snapshot, people: saved.people });
}

export async function savePersonPrefs(personId: string, prefs: { subsetor?: string; notifs?: Record<string, boolean> }) {
  const saved = await request<{ people: Snapshot['people'] }>(`/api/people/${encodeURIComponent(personId)}`, { method: 'PUT', body: JSON.stringify(prefs) });
  emit({ ...snapshot, people: saved.people });
}

export const directoryPeople: Employee[] = [
  { ...currentUser, email: 'matheus.larrie@unica.local' },
  ...employees.filter((employee) => employee.id !== currentUser.id),
];

export function wallpaperUrl(version: number) {
  return `/api/wallpaper?v=${version}`;
}
