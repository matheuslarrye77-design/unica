import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import type { Connect } from 'vite';
import { teamRoster } from '../src/data/team.js';
import { foldTeam, mergeTeamRoster } from './teamRoster.mjs';
import { createFeedStore, FEED_LOAD_UNAVAILABLE, FEED_UNAVAILABLE } from './feedStore.mjs';
import { LOGIN_REQUIRED } from '../src/lib/loginGate.js';
import { builtinAccounts } from './auth/accounts.js';
import { loginAccounts } from './auth/ghostAccounts.mjs';
import { resolveRequestUser } from './auth/requestUser.mjs';
import { hashPassword, normalizeLoginId } from './auth/credentials.mjs';
import { performLogin, performLogout, performPasswordChange, performSession } from './auth/flow.mjs';
import { applyAuthResult } from './auth/http.mjs';
import { createLocalStore, hasLocalPassword, localPasswordMatches, setLocalPassword } from './auth/localStore.mjs';
import { persistAccountPassword } from './auth/persistPassword.mjs';
import { supabaseAuthStore, supabaseConfigError } from './auth/supabaseStore.mjs';
import { findTeamAccount, INITIAL_TEAM_PASSWORD, PREVIOUS_TEAM_PASSWORD, withTeamAccounts } from './auth/teamAccounts.mjs';
import { respondFirstAccess } from './firstAccess.mjs';
import { readFirstAccessPeople, saveFirstAccessPerson } from './firstAccessStore.mjs';
import { hasPasswordRecord } from './passwordVault.mjs';
import { isLeader } from './auth/permissions.mjs';
import { handleBirthdayCard } from './birthdayCard.mjs';
import { handleCelebrations } from './celebrations/api.mjs';
import { gifMediaUrl, searchGifs } from './giphy.mjs';
import { handleStickerRequest, stickerMediaUrl } from './stickers.mjs';
import { dataDir } from './dataDir.mjs';
import { commitDocument, loadUploadSession, readDocument, readUploadOwner } from './durable.mjs';
import { hydrateProfilePhotos, liveAvatar, readProfilePhotos, saveProfilePhoto } from './profilePhotos.mjs';
import { handlePhoto, handleUpload } from './uploads.js';
import { handleGoals } from './goalsApi.mjs';
import { canSeeMood, canSeePost, cleanAudience, cleanMood, cleanMoodAudience } from './postPrivacy.mjs';
import { commentPreview, dropNotifications, findPersonByName, listNotifications, markNotifications, notifyComment, notifyMention, notifyMentionsInText, queueReaction } from './notifications.mjs';

type Account = {
  id: string;
  name: string;
  role: string;
  department: string;
  avatar: string;
  email: string;
};

type Comment = {
  id: string;
  author: string;
  authorId: string;
  avatar: string;
  body: string;
  time: string;
  likes: number;
  likedBy: string[];
  media?: { kind: 'gif' | 'sticker' | 'image' | 'video' | 'audio' | 'document'; url: string; name?: string } | { kind: 'gif' | 'sticker' | 'image' | 'video' | 'audio' | 'document'; url: string; name?: string }[];
  blocks?: (
    | { type: 'text'; text: string }
    | { type: 'gif' | 'sticker' | 'image' | 'video' | 'audio' | 'document'; url: string; name?: string }
  )[];
  replyTo?: string;
  createdAt?: string;
};

type Reaction = { userId: string; name: string; kind: 'like' | 'love' };

type FeedPost = {
  id: string;
  kind: string;
  author: string;
  authorId: string;
  role: string;
  department: string;
  avatar: string;
  time: string;
  body: string;
  image?: string;
  images?: string[];
  blocks?: (
    | { type: 'text'; text: string }
    | { type: 'image'; url: string; display?: 'sticker' | 'gif'; frame?: 'sm' | 'md' | 'lg' }
    | { type: 'video' | 'audio' | 'document'; url: string; name: string; start?: number; duration?: number }
    | { type: 'poll' }
  )[];
  attachment?: { type: 'video' | 'document' | 'audio'; name: string; url?: string; start?: number; duration?: number };
  attachments?: { type: 'video' | 'document' | 'audio'; name: string; url?: string; start?: number; duration?: number }[];
  likes: number;
  likedBy: string[];
  reactions?: Reaction[];
  shares: number;
  comments: Comment[];
  bannerTitle?: string;
  recognizedName?: string;
  recognizedBy?: string;
  receivedRecognition?: boolean;
  caption?: string;
  comment?: string;
  tag?: string;
  journalCategory?: string;
  journalExcerpt?: string;
  nonce?: string;
  poll?: { id: string; label: string; votes: number }[];
  pollMultiple?: boolean;
  pollShowVoters?: boolean;
  pollClosesAt?: string;
  votes?: Record<string, string>;
  voteSets?: Record<string, string[]>;
  voteNames?: Record<string, string>;
  voteAvatars?: Record<string, string>;
  voteOrder?: string[];
  eventWhen?: string;
  eventWhere?: string;
  audience?: 'team' | 'management';
  mood?: string;
  moodAudience?: 'team' | 'management' | 'self';
  shareMood?: boolean;
  journalHref?: string;
  createdAt: string;
  updatedAt?: string;
};

type Repost = {
  id: string;
  userId: string;
  userName: string;
  avatar: string;
  originalId: string;
  note: string;
  createdAt: string;
};

type Colleague = Account & { phone?: string; ramal?: string; funcao: string };

type AuthStore = {
  salt: string;
  passwordHash: string;
  sessions: Record<string, string>;
  favorites: Record<string, string[]>;
  colleagues: Colleague[];
  rosterPatches?: Record<string, Partial<Colleague>>;
  rosterHidden?: string[];
  passwords?: Record<string, { salt: string; hash: string; mustChange?: boolean }>;
};

type FeedStore = {
  posts: FeedPost[];
  reposts: Repost[];
  saved?: Record<string, string[]>;
  deletedIds?: string[];
  deletedRepostIds?: string[];
};

const helena: Account = {
  id: 'helena',
  name: 'Helena Duarte',
  role: 'Gerente',
  department: 'Gestão',
  avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=HelenaDuarte',
  email: 'helena.duarte@unica.local',
};

const FUNCOES = ['Líder', 'Supervisor', 'Chat', 'E-mail', 'Ligação'];
const EVENT_TYPES = ['reuniao', 'evento', 'aniversario', 'ferias', 'folga', 'outro'] as const;

type AgendaEvent = {
  id: string;
  title: string;
  type: (typeof EVENT_TYPES)[number];
  date: string;
  startTime: string;
  endTime: string;
  place: string;
  description: string;
  participantIds: string[];
  everyone: boolean;
  personId: string;
  personName: string;
  avatar: string;
  ownerId?: string;
};

function canRecognize(user: { id: string; role: string; department?: string }) {
  return isLeader(user);
}

function foldPerson(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function samePerson(left: string | undefined, right: string | undefined) {
  const a = foldPerson(String(left ?? ''));
  const b = foldPerson(String(right ?? ''));
  return Boolean(a && b && a === b);
}

const accounts: Account[] = loginAccounts(builtinAccounts());

function cleanImage(value: unknown) {
  if (typeof value !== 'string' || !value || value.length > 2_000 || value.includes('..')) return undefined;
  if (value.startsWith('/api/uploads/up-') || value.startsWith('https://') || value.startsWith('http://') || value.startsWith('/')) return value;
  return undefined;
}

function cleanImages(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.map(cleanImage).filter((item): item is string => Boolean(item)).slice(0, 10);
}

function cleanAttachment(value: unknown): FeedPost['attachment'] | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const item = value as { type?: string; name?: string; url?: string; start?: number; duration?: number };
  if (item.type !== 'video' && item.type !== 'document' && item.type !== 'audio') return undefined;
  const name = String(item.name ?? '').trim().slice(0, 180);
  if (!name) return undefined;
  const url = typeof item.url === 'string' && item.url.startsWith('/api/uploads/up-') ? item.url : undefined;
  if (!url) return undefined;
  if (item.type !== 'audio') return { type: item.type, name, url };
  const start = Number(item.start ?? 0);
  const duration = Number(item.duration ?? 0);
  const roundTime = (value: number) => Math.round(value * 100) / 100;
  const clip = Number.isFinite(start) && Number.isFinite(duration) && start >= 0 && duration > 0 && duration <= 120 * 60
    ? { start: roundTime(start), duration: roundTime(duration) }
    : {};
  return { type: item.type, name, url, ...clip };
}

function cleanAttachments(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const cleaned = cleanAttachment(item);
    return cleaned ? [cleaned] : [];
  }).slice(0, 12);
}

function cleanBlocks(value: unknown, limit = 4000): FeedPost['blocks'] {
  if (!Array.isArray(value)) return [];
  const blocks: NonNullable<FeedPost['blocks']> = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const block = entry as { type?: string; text?: string; url?: string; display?: string; frame?: string };
    if (block.type === 'text') {
      const raw = String(block.text ?? '').slice(0, limit);
      const text = raw.replace(/^[ \t]+|[ \t]+$/g, '');
      if (text.trim()) blocks.push({ type: 'text', text });
      else if (text.includes('\n')) blocks.push({ type: 'text', text });
    }
    if (block.type === 'image') {
      const url = cleanImage(block.url);
      const display = block.display === 'sticker' || block.display === 'gif' ? block.display : undefined;
      const frame = block.frame === 'sm' || block.frame === 'md' || block.frame === 'lg' ? block.frame : undefined;
      if (url) blocks.push({ type: 'image', url, ...(display ? { display } : {}), ...(frame ? { frame } : {}) });
    }
    if (block.type === 'video' || block.type === 'audio' || block.type === 'document') {
      const file = cleanAttachment(block);
      if (file?.url) blocks.push({ type: file.type, url: file.url, name: file.name, ...(file.start !== undefined ? { start: file.start, duration: file.duration } : {}) });
    }
    if (block.type === 'poll') blocks.push({ type: 'poll' });
    if (blocks.length >= 20) break;
  }
  return blocks;
}

function fileBlocks(blocks: FeedPost['blocks']) {
  return (blocks ?? []).flatMap((block) => {
    if (block.type !== 'video' && block.type !== 'audio' && block.type !== 'document') return [];
    return [{ type: block.type, name: block.name, url: block.url, ...(block.start !== undefined ? { start: block.start, duration: block.duration } : {}) }];
  });
}

function clearPostPoll(post: FeedPost) {
  post.poll = undefined;
  post.pollMultiple = undefined;
  post.pollShowVoters = undefined;
  post.pollClosesAt = undefined;
  post.votes = {};
  post.voteSets = {};
}

function applyPollUpdate(post: FeedPost, labels: string[], multiple: boolean, showVoters: boolean, closes?: string) {
  const previous = post.poll ?? [];
  const used = new Set<string>();
  const poll = labels.map((label, index) => {
    const match = previous.find((item) => !used.has(item.id) && item.label.toLowerCase() === label.toLowerCase());
    if (match) used.add(match.id);
    return { id: match?.id ?? `opt-${Date.now()}-${index + 1}`, label, votes: 0 };
  });
  const allowed = new Set(poll.map((item) => item.id));
  const voteSets: Record<string, string[]> = {};
  for (const [userId, picked] of Object.entries(post.voteSets ?? {})) {
    let next = picked.filter((id) => allowed.has(id));
    if (!multiple && next.length > 1) next = [next[next.length - 1]];
    if (next.length) voteSets[userId] = next;
  }
  const votes: Record<string, string> = {};
  for (const [userId, optionId] of Object.entries(post.votes ?? {})) {
    if (allowed.has(optionId) && !voteSets[userId]) votes[userId] = optionId;
  }
  for (const option of poll) {
    const counted = new Set<string>();
    for (const [userId, picked] of Object.entries(voteSets)) if (picked.includes(option.id)) counted.add(userId);
    for (const [userId, optionId] of Object.entries(votes)) if (optionId === option.id) counted.add(userId);
    option.votes = counted.size;
  }
  post.poll = poll;
  post.pollMultiple = multiple;
  post.pollShowVoters = showVoters;
  post.pollClosesAt = closes;
  post.voteSets = voteSets;
  post.votes = votes;
}

function cleanMedia(value: unknown): { kind: 'gif' | 'sticker' | 'image' | 'video' | 'audio' | 'document'; url: string; name?: string } | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const item = value as { kind?: string; url?: string; name?: string };
  const url = String(item.url ?? '');
  const allowed = url.startsWith('/api/uploads/up-')
    || /^\/figurinhas\/[a-z0-9-]+\.(svg|png|jpe?g|webp)$/.test(url)
    || /^\/gifs\/[a-z0-9-]+\.gif$/.test(url)
    || /^https:\/\/fonts\.gstatic\.com\/s\/e\/notoemoji\/latest\/[a-z0-9_]+\/512\.webp$/.test(url)
    || (url.startsWith('https://cdn.jsdelivr.net/gh/microsoft/fluentui-emoji@main/assets/') && /_3d(?:_default)?\.png$/.test(url))
    || Boolean(gifMediaUrl(url))
    || Boolean(stickerMediaUrl(url));
  if (!allowed) return undefined;
  if (item.kind !== 'gif' && item.kind !== 'sticker' && item.kind !== 'image' && item.kind !== 'video' && item.kind !== 'audio' && item.kind !== 'document') return undefined;
  if ((item.kind === 'image' || item.kind === 'video' || item.kind === 'audio' || item.kind === 'document') && !url.startsWith('/api/uploads/up-')) return undefined;
  const name = String(item.name ?? '').trim().slice(0, 120);
  return { kind: item.kind, url, ...(name ? { name } : {}) };
}

function cleanMediaList(value: unknown) {
  const list = Array.isArray(value) ? value : value ? [value] : [];
  return list.map((item) => cleanMedia(item)).filter((item): item is NonNullable<ReturnType<typeof cleanMedia>> => Boolean(item)).slice(0, 8);
}

function cleanCommentBlocks(value: unknown) {
  if (!Array.isArray(value)) return [];
  const blocks: NonNullable<Comment['blocks']> = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || blocks.length >= 24) continue;
    const row = item as Record<string, unknown>;
    const type = String(row.type ?? '');
    if (type === 'text') {
      const text = String(row.text ?? '').slice(0, 2000);
      if (text.trim()) blocks.push({ type: 'text', text });
      else if (text.includes('\n')) blocks.push({ type: 'text', text: '\n'.repeat(Math.min(text.split('\n').length - 1, 8)) });
      continue;
    }
    const media = cleanMedia({ kind: type, url: row.url, name: row.name });
    if (!media) continue;
    if (blocks.filter((block) => block.type !== 'text').length >= 8) continue;
    blocks.push({ type: media.kind, url: media.url, ...(media.name ? { name: media.name } : {}) });
  }
  return blocks;
}

function wroteIt(authorId: string | undefined, authorName: string | undefined, userId: string, userName: string) {
  if (authorId) return authorId === userId;
  return Boolean(authorName) && authorName === userName;
}

function reactionsOf(post: FeedPost): Reaction[] {
  if (Array.isArray(post.reactions)) return post.reactions;
  return (post.likedBy ?? []).map((id) => ({ userId: id, name: 'Colaborador', kind: 'like' as const }));
}

function formatWhen(iso?: string) {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function readBody(req: IncomingMessage) {
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

export function extraApi(): Connect.NextHandleFunction {
  const dir = dataDir();
  const authFile = path.join(dir, 'auth.json');
  const rosterFile = path.join(dir, 'roster.json');
  const eventsFile = path.join(dir, 'events.json');
  const mural = createFeedStore({ dir, bundledFallback: true });

  function storageFailed(result: { error?: string; kind?: string } | null | undefined) {
    return Boolean(result && (result.error === 'storage' || result.kind === 'storage'));
  }

  function failFeed(res: ServerResponse, load = false) {
    send(res, 503, { error: 'storage', message: load ? FEED_LOAD_UNAVAILABLE : FEED_UNAVAILABLE });
  }

  function readDeletedIds(value: unknown) {
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 80) : [];
  }

  function loadEventStore() {
    try {
      const parsed = JSON.parse(fs.readFileSync(eventsFile, 'utf8')) as { events?: AgendaEvent[]; deletedIds?: unknown };
      return {
        events: Array.isArray(parsed.events) ? parsed.events : [],
        deletedIds: readDeletedIds(parsed.deletedIds),
      };
    } catch {
      return { events: [] as AgendaEvent[], deletedIds: [] as string[] };
    }
  }

  function loadEvents(): AgendaEvent[] {
    const store = loadEventStore();
    const blocked = new Set(store.deletedIds);
    return store.events.filter((item) => item?.id && !blocked.has(item.id));
  }

  function writeEventsFile(events: AgendaEvent[], deletedIds = loadEventStore().deletedIds) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(eventsFile, JSON.stringify({ events, deletedIds: [...new Set(deletedIds)], initialized: true }, null, 2));
  }

  function saveEvents(events: AgendaEvent[], deletedIds = loadEventStore().deletedIds) {
    writeEventsFile(events, deletedIds);
    void commitDocument('events', { events, deletedIds: [...new Set(deletedIds)], initialized: true }).catch(() => {
      console.error('[unica] events write', 'failed');
    });
  }

  async function loadEventsDurable() {
    try {
      const remote = await readDocument('events');
      const payload = remote && typeof remote === 'object' && 'payload' in remote ? (remote as { payload?: { events?: AgendaEvent[]; deletedIds?: unknown } }).payload : null;
      if (payload && typeof payload === 'object' && Array.isArray(payload.events)) {
        const local = loadEventStore();
        const deletedIds = [...new Set([...local.deletedIds, ...readDeletedIds(payload.deletedIds)])];
        const blocked = new Set(deletedIds);
        const byId = new Map<string, AgendaEvent>();
        for (const item of [...local.events, ...payload.events]) {
          if (item?.id && !blocked.has(item.id)) byId.set(item.id, item);
        }
        writeEventsFile([...byId.values()], deletedIds);
      }
    } catch {
      /* o arquivo local segue valendo */
    }
    return loadEventStore();
  }

  const journalFile = path.join(dir, 'journal.json');
  const retiredDrafts = ['j-rascunho'];

  function readSavedMap(value: unknown) {
    if (!value || typeof value !== 'object') return {} as Record<string, string[]>;
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).flatMap(([userId, ids]) => {
      if (!userId || userId.length > 80 || !Array.isArray(ids)) return [];
      const clean = ids.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 80).slice(0, 200);
      return [[userId, clean]];
    }));
  }

  function loadJournal() {
    try {
      const parsed = JSON.parse(fs.readFileSync(journalFile, 'utf8')) as { initialized?: boolean; articles?: unknown; deletedIds?: unknown; saved?: unknown; documentSaved?: unknown; covers?: unknown };
      return {
        initialized: Boolean(parsed.initialized),
        articles: Array.isArray(parsed.articles) ? parsed.articles : [],
        deletedIds: Array.isArray(parsed.deletedIds) ? parsed.deletedIds.filter((id): id is string => typeof id === 'string') : [],
        saved: readSavedMap(parsed.saved),
        documentSaved: readSavedMap(parsed.documentSaved),
        covers: readCovers(parsed.covers),
      };
    } catch {
      return { initialized: false, articles: [] as unknown[], deletedIds: [] as string[], saved: {} as Record<string, string[]>, documentSaved: {} as Record<string, string[]>, covers: [] as { id: string; url: string; createdAt: string }[] };
    }
  }

  function readCovers(value: unknown) {
    if (!Array.isArray(value)) return [] as { id: string; url: string; createdAt: string }[];
    return value.flatMap((entry) => {
      if (!entry || typeof entry !== 'object') return [];
      const row = entry as Record<string, unknown>;
      const id = clip(row.id, 80).trim();
      const url = clip(row.url, 2000).trim();
      const createdAt = clip(row.createdAt, 40);
      if (!id || !url) return [];
      if (!url.startsWith('/api/') && !url.startsWith('/jornal/') && !url.startsWith('https://') && !url.startsWith('http://')) return [];
      return [{ id, url, createdAt }];
    }).slice(0, 40);
  }

  function keptCovers() {
    try {
      const parsed = JSON.parse(fs.readFileSync(journalFile, 'utf8')) as { covers?: unknown };
      return readCovers(parsed.covers);
    } catch {
      return [] as { id: string; url: string; createdAt: string }[];
    }
  }

  function saveJournal(store: { initialized: boolean; articles: unknown[]; deletedIds: string[]; saved?: Record<string, string[]>; documentSaved?: Record<string, string[]>; covers?: { id: string; url: string; createdAt: string }[] }) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(journalFile, JSON.stringify({ ...store, covers: store.covers ?? keptCovers(), saved: store.saved ?? {}, documentSaved: store.documentSaved ?? {} }));
  }

  async function keepJournal(store: { initialized: boolean; articles: unknown[]; deletedIds: string[]; saved?: Record<string, string[]>; documentSaved?: Record<string, string[]>; covers?: { id: string; url: string; createdAt: string }[] }) {
    saveJournal(store);
    try {
      await commitDocument('journal', { ...store, covers: store.covers ?? keptCovers(), saved: store.saved ?? {}, documentSaved: store.documentSaved ?? {} });
    } catch {
      console.error('[unica] journal write', 'failed');
    }
  }

  async function loadJournalDurable() {
    try {
      const remote = await readDocument('journal');
      const payload = remote && typeof remote === 'object' && 'payload' in remote ? (remote as { payload?: { initialized?: boolean; articles?: unknown; deletedIds?: unknown; saved?: unknown; documentSaved?: unknown; covers?: unknown } }).payload : null;
      if (payload && typeof payload === 'object' && (payload.initialized || Array.isArray(payload.articles))) {
        saveJournal({
          initialized: Boolean(payload.initialized) || (Array.isArray(payload.articles) && payload.articles.length > 0),
          articles: Array.isArray(payload.articles) ? payload.articles : [],
          deletedIds: Array.isArray(payload.deletedIds) ? payload.deletedIds.filter((id): id is string => typeof id === 'string') : [],
          saved: readSavedMap(payload.saved),
          documentSaved: readSavedMap(payload.documentSaved),
          covers: readCovers(payload.covers),
        });
      }
    } catch {
      /* o arquivo local segue valendo */
    }
    return loadJournal();
  }

  function presentJournal(store: { initialized: boolean; articles: unknown[]; deletedIds: string[] }) {
    const deletedIds = [...new Set([...store.deletedIds, ...retiredDrafts])].slice(0, 2000);
    const blocked = new Set(deletedIds);
    const articles = store.articles.filter((article) => {
      if (!article || typeof article !== 'object') return false;
      const id = String((article as { id?: unknown }).id ?? '');
      return Boolean(id) && !blocked.has(id);
    });
    return { initialized: store.initialized, articles, deletedIds };
  }

  function clip(value: unknown, max: number) {
    return String(value ?? '').slice(0, max);
  }

  function cleanJournalArticle(value: unknown) {
    if (!value || typeof value !== 'object') return null;
    const item = value as Record<string, unknown>;
    const id = clip(item.id, 80).trim();
    const category = clip(item.category, 40);
    const status = clip(item.status, 20);
    if (!id) return null;
    if (!['processos', 'urgente', 'social', 'treinamentos'].includes(category)) return null;
    if (!['published', 'draft', 'removed'].includes(status)) return null;
    const media = Array.isArray(item.media) ? item.media.slice(0, 8).flatMap((entry) => {
      if (!entry || typeof entry !== 'object') return [];
      const row = entry as Record<string, unknown>;
      const kind = clip(row.kind, 20);
      const mediaId = clip(row.id, 80).trim();
      const url = clip(row.url, 2_000_000);
      if (!mediaId || !url || !['image', 'audio', 'video', 'document'].includes(kind)) return [];
      return [{
        id: mediaId,
        name: clip(row.name, 180),
        kind,
        url,
        ...(typeof row.start === 'number' ? { start: row.start } : {}),
        ...(typeof row.duration === 'number' ? { duration: row.duration } : {}),
      }];
    }) : [];
    const comments = Array.isArray(item.comments) ? item.comments.slice(0, 200).flatMap((entry) => {
      if (!entry || typeof entry !== 'object') return [];
      const row = entry as Record<string, unknown>;
      const commentId = clip(row.id, 80).trim();
      if (!commentId) return [];
      const replyTo = clip(row.replyTo, 80).trim();
      const media = Array.isArray(row.media) ? row.media.slice(0, 8).flatMap((piece) => {
        if (!piece || typeof piece !== 'object') return [];
        const file = piece as Record<string, unknown>;
        const kind = clip(file.kind, 20);
        const url = clip(file.url, 2000);
        if (!['gif', 'sticker', 'image', 'video', 'audio', 'document'].includes(kind)) return [];
        if (!url.startsWith('/api/') && !url.startsWith('/figurinhas/') && !url.startsWith('https://')) return [];
        return [{ kind, url, ...(typeof file.name === 'string' && file.name ? { name: clip(file.name, 180) } : {}) }];
      }) : [];
      const blocks: { type: string; text?: string; url?: string; name?: string }[] = [];
      if (Array.isArray(row.blocks)) {
        for (const block of row.blocks.slice(0, 24)) {
          if (!block || typeof block !== 'object' || blocks.length >= 24) continue;
          const piece = block as Record<string, unknown>;
          const type = clip(piece.type, 20);
          if (type === 'text') {
            const text = clip(piece.text, 2000);
            if (text.trim()) blocks.push({ type: 'text', text });
            continue;
          }
          if (!['gif', 'sticker', 'image', 'video', 'audio', 'document'].includes(type)) continue;
          const url = clip(piece.url, 2000);
          if (!url.startsWith('/api/') && !url.startsWith('/figurinhas/') && !url.startsWith('https://')) continue;
          const name = typeof piece.name === 'string' && piece.name ? clip(piece.name, 180) : '';
          blocks.push({ type, url, ...(name ? { name } : {}) });
        }
      }
      return [{
        id: commentId,
        author: clip(row.author, 120),
        text: clip(row.text, 4000),
        date: clip(row.date, 40),
        ...(replyTo ? { replyTo } : {}),
        likes: Math.max(0, Number(row.likes) || 0),
        likedBy: Array.isArray(row.likedBy) ? row.likedBy.filter((name): name is string => typeof name === 'string').slice(0, 500) : [],
        ...(media.length ? { media } : {}),
        ...(blocks.length ? { blocks } : {}),
      }];
    }) : [];
    return {
      id,
      title: clip(item.title, 150),
      content: clip(item.content, 500_000),
      category,
      cover: clip(item.cover, 2_000_000),
      date: clip(item.date, 40),
      author: clip(item.author, 120),
      ...(typeof item.authorId === 'string' && item.authorId.trim() ? { authorId: clip(item.authorId, 80).trim() } : {}),
      status,
      pinned: Boolean(item.pinned) && status === 'published',
      ...(typeof item.pinnedAt === 'string' ? { pinnedAt: clip(item.pinnedAt, 40) } : {}),
      media,
      comments,
      reactions: Math.max(0, Number(item.reactions) || 0),
      reactedBy: Array.isArray(item.reactedBy) ? item.reactedBy.filter((name): name is string => typeof name === 'string').slice(0, 500) : [],
    };
  }

  function realDay(value: string) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  }

  function realClock(value: string) {
    if (!value) return true;
    const match = /^(\d{2}):(\d{2})$/.exec(value);
    if (!match) return false;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    return hour < 24 && minute < 60;
  }

  function readEvent(body: Partial<AgendaEvent>, current?: AgendaEvent): AgendaEvent | null {
    const type = String(body.type ?? current?.type ?? '');
    if (!EVENT_TYPES.includes(type as AgendaEvent['type'])) return null;
    const date = String(body.date ?? current?.date ?? '');
    if (!realDay(date)) return null;
    const personName = String(body.personName ?? current?.personName ?? '').trim();
    const title = String(body.title ?? current?.title ?? '').trim() || (type === 'aniversario' ? `Aniversário de ${personName}` : '');
    if (!title) return null;
    if (type === 'aniversario' && !personName) return null;
    const startTime = type === 'aniversario' ? '' : String(body.startTime ?? current?.startTime ?? '').slice(0, 5);
    const endTime = type === 'aniversario' ? '' : String(body.endTime ?? current?.endTime ?? '').slice(0, 5);
    if (!realClock(startTime) || !realClock(endTime)) return null;
    if (startTime && endTime && endTime <= startTime) return null;
    return {
      id: current?.id ?? `evt-${Date.now()}`,
      title,
      type: type as AgendaEvent['type'],
      date,
      startTime,
      endTime,
      place: String(body.place ?? current?.place ?? '').trim(),
      description: String(body.description ?? current?.description ?? '').trim(),
      everyone: Boolean(body.everyone ?? current?.everyone),
      participantIds: Boolean(body.everyone ?? current?.everyone) ? [] : (Array.isArray(body.participantIds) ? body.participantIds.map(String) : current?.participantIds ?? []),
      personId: String(body.personId ?? current?.personId ?? ''),
      personName,
      avatar: String(body.avatar ?? current?.avatar ?? ''),
      ownerId: String(body.ownerId ?? current?.ownerId ?? ''),
    };
  }

  function canSeeEvent(event: AgendaEvent, user: Account) {
    if (isLeader(user)) return true;
    if (event.type === 'aniversario' || event.everyone) return true;
    if (event.ownerId && event.ownerId === user.id) return true;
    if ((event.participantIds ?? []).includes(user.id)) return true;
    return !event.ownerId;
  }

  function personalEvent(event: AgendaEvent, user: Account): AgendaEvent {
    return { ...event, everyone: false, participantIds: [], ownerId: user.id, type: event.type === 'aniversario' ? 'reuniao' : event.type, personId: '', personName: '', avatar: '' };
  }

  function readRoster(): { colleagues: Colleague[]; patches: Record<string, Partial<Colleague>>; hidden: string[] } | null {
    try {
      const parsed = JSON.parse(fs.readFileSync(rosterFile, 'utf8')) as { colleagues?: Colleague[]; patches?: Record<string, Partial<Colleague>>; hidden?: unknown };
      if (!parsed || typeof parsed !== 'object') return null;
      return {
        colleagues: Array.isArray(parsed.colleagues) ? parsed.colleagues : [],
        patches: parsed.patches && typeof parsed.patches === 'object' ? parsed.patches : {},
        hidden: Array.isArray(parsed.hidden) ? parsed.hidden.filter((id): id is string => typeof id === 'string') : [],
      };
    } catch {
      return null;
    }
  }

  function loadAuth(): AuthStore {
    let store: AuthStore;
    try {
      store = JSON.parse(fs.readFileSync(authFile, 'utf8')) as AuthStore;
    } catch {
      const salt = randomBytes(16).toString('hex');
      store = {
        salt,
        passwordHash: hashPassword('1234', salt),
        sessions: {},
        favorites: {},
        colleagues: [],
        passwords: {},
      };
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(authFile, JSON.stringify(store, null, 2));
    }
    const roster = readRoster();
    if (roster) {
      store.colleagues = roster.colleagues;
      store.rosterPatches = roster.patches;
      store.rosterHidden = roster.hidden;
    }
    return store;
  }

  function saveAuth(store: AuthStore) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(authFile, JSON.stringify(store, null, 2));
    const patches = store.rosterPatches ?? {};
    const hidden = store.rosterHidden ?? [];
    const colleagues = Array.isArray(store.colleagues) ? store.colleagues : [];
    if (!fs.existsSync(rosterFile) && colleagues.length === 0 && hidden.length === 0 && Object.keys(patches).length === 0) return;
    fs.writeFileSync(rosterFile, JSON.stringify({ colleagues, patches, hidden }, null, 2));
  }

  function directoryAccounts() {
    return withTeamAccounts(accounts, dir);
  }

  function noticePeople() {
    return directoryAccounts().map((person) => ({ id: person.id, name: person.name, avatar: person.avatar }));
  }

  async function safeNotify(task: () => Promise<void>) {
    try {
      await task();
    } catch {
      /* a ação principal já foi gravada */
    }
  }

  async function notifyJournalDiff(before: { id?: string; author?: string; authorId?: string; comments?: { id: string; author: string; text: string; replyTo?: string; likedBy?: string[]; media?: unknown }[]; reactedBy?: string[] }[], after: typeof before, actor: Account) {
    const people = noticePeople();
    const previous = new Map(before.filter((item) => item.id).map((item) => [item.id as string, item]));
    for (const article of after) {
      if (!article.id) continue;
      const old = previous.get(article.id);
      const href = `/announcements/${article.id}`;
      const owner = article.authorId || findPersonByName(people, article.author ?? '')?.id || '';
      const oldComments = new Map((old?.comments ?? []).map((comment) => [comment.id, comment]));
      for (const comment of article.comments ?? []) {
        const prior = oldComments.get(comment.id);
        if (!prior) {
          const author = findPersonByName(people, comment.author);
          if (comment.author !== actor.name && author?.id !== actor.id) continue;
          const shown = commentPreview(comment.text, comment.media);
          if (comment.replyTo) {
            const parent = (article.comments ?? []).find((item) => item.id === comment.replyTo);
            const parentPerson = parent ? findPersonByName(people, parent.author) : null;
            if (parentPerson) {
              await notifyMention(dir, {
                userId: parentPerson.id,
                actorId: actor.id,
                actorName: actor.name,
                actorAvatar: actor.avatar,
                action: 'respondeu seu comentário',
                preview: shown.preview,
                media: shown.media,
                href,
                targetId: article.id,
              });
            }
          } else if (owner) {
            await notifyComment(dir, {
              userId: owner,
              actorId: actor.id,
              actorName: actor.name,
              actorAvatar: actor.avatar,
              action: 'comentou na sua publicação',
              preview: shown.preview,
              media: shown.media,
              href,
              targetId: article.id,
            });
          }
          await notifyMentionsInText(dir, {
            text: comment.text,
            people,
            actor,
            href,
            targetId: article.id,
            preview: comment.text,
            media: comment.media,
          });
        } else {
          const beforeLikes = new Set(prior.likedBy ?? []);
          for (const name of comment.likedBy ?? []) {
            if (beforeLikes.has(name) || name !== actor.name) continue;
            const ownerComment = findPersonByName(people, comment.author);
            if (!ownerComment) continue;
            await queueReaction(dir, {
              userId: ownerComment.id,
              actorId: actor.id,
              actorName: actor.name,
              actorAvatar: actor.avatar,
              targetId: comment.id,
              href,
              action: 'reagiu ao seu comentário',
            });
          }
        }
      }
      const oldReactions = new Set(old?.reactedBy ?? []);
      if ((article.reactedBy ?? []).includes(actor.name) && !oldReactions.has(actor.name) && owner) {
        await queueReaction(dir, {
          userId: owner,
          actorId: actor.id,
          actorName: actor.name,
          actorAvatar: actor.avatar,
          targetId: article.id,
          href,
          action: 'reagiu à sua publicação',
        });
      }
    }
  }

  function chatReactionNames(rx: Record<string, string[]> | undefined) {
    return new Set(Object.values(rx ?? {}).flat());
  }

  function chatNoticeMedia(item: { media?: unknown; blocks?: unknown }) {
    if (Array.isArray(item.media) && item.media.length) return item.media;
    if (!Array.isArray(item.blocks)) return item.media;
    return item.blocks.flatMap((block) => {
      if (!block || typeof block !== 'object') return [];
      const row = block as { type?: string };
      if (row.type === 'image') return [{ kind: 'img' }];
      if (row.type === 'video') return [{ kind: 'video' }];
      return [];
    });
  }

  function chatNoticeText(item: { text?: string; blocks?: unknown }) {
    const text = String(item.text ?? '').trim();
    if (text) return text;
    if (!Array.isArray(item.blocks)) return '';
    return item.blocks.flatMap((block) => {
      if (!block || typeof block !== 'object') return [];
      const row = block as { type?: string; text?: string };
      return row.type === 'text' && row.text ? [row.text] : [];
    }).join('\n').trim();
  }

  async function notifyChatDiff(before: { id: number; authorId: string; text: string; media?: unknown; blocks?: unknown; rx?: Record<string, string[]>; rep?: { id: string; authorId: string; text: string; media?: unknown; blocks?: unknown; rx?: Record<string, string[]>; kids?: unknown[] }[] }[], after: typeof before, actor: Account) {
    const people = noticePeople();
    const previous = new Map(before.map((item) => [item.id, item]));
    const walkReplies = (replies: { id: string; authorId: string; text: string; media?: unknown; rx?: Record<string, string[]>; kids?: unknown[] }[] | undefined, oldReplies: typeof replies, messageId: number, parentAuthorId: string) => {
      const oldMap = new Map((oldReplies ?? []).map((reply) => [reply.id, reply]));
      for (const reply of replies ?? []) {
        const prior = oldMap.get(reply.id);
        const href = '/feedbacks';
        if (!prior && reply.authorId === actor.id) {
          const shown = commentPreview(chatNoticeText(reply), chatNoticeMedia(reply));
          if (parentAuthorId) {
            void notifyMention(dir, {
              userId: parentAuthorId,
              actorId: actor.id,
              actorName: actor.name,
              actorAvatar: actor.avatar,
              action: 'respondeu seu post em Feedbacks',
              preview: shown.preview,
              media: shown.media,
              href,
              targetId: String(messageId),
            });
          }
          void notifyMentionsInText(dir, { text: chatNoticeText(reply), people, actor, href, targetId: String(messageId), preview: chatNoticeText(reply), media: chatNoticeMedia(reply) });
        } else if (prior) {
          const beforeNames = chatReactionNames(prior.rx);
          if ([...chatReactionNames(reply.rx)].some((name) => name === actor.name && !beforeNames.has(name))) {
            void queueReaction(dir, {
              userId: reply.authorId,
              actorId: actor.id,
              actorName: actor.name,
              actorAvatar: actor.avatar,
              targetId: reply.id,
              href,
              action: 'reagiu à sua mensagem',
            });
          }
        }
        walkReplies(reply.kids as typeof replies, prior?.kids as typeof replies, messageId, reply.authorId);
      }
    };
    for (const message of after) {
      const old = previous.get(message.id);
      if (!old && message.authorId === actor.id) {
        await notifyMentionsInText(dir, { text: chatNoticeText(message), people, actor, href: '/feedbacks', targetId: String(message.id), preview: chatNoticeText(message), media: chatNoticeMedia(message) });
      }
      if (old) {
        const beforeNames = chatReactionNames(old.rx);
        if ([...chatReactionNames(message.rx)].some((name) => name === actor.name && !beforeNames.has(name))) {
          await queueReaction(dir, {
            userId: message.authorId,
            actorId: actor.id,
            actorName: actor.name,
            actorAvatar: actor.avatar,
            targetId: String(message.id),
            href: '/feedbacks',
            action: 'reagiu à sua mensagem',
          });
        }
      }
      walkReplies(message.rep, old?.rep, message.id, message.authorId);
    }
  }

  function knownLoginEmail(email: string) {
    const loginId = String(email ?? '').trim().toLowerCase();
    return accounts.some((item) => item.email.toLowerCase() === loginId);
  }

  async function ensureColleagueLogin(colleague: Account, fresh: boolean) {
    if (!supabaseConfigError()) {
      const result = await supabaseAuthStore().createUser(colleague, INITIAL_TEAM_PASSWORD);
      if (fresh && result.exists && !result.created) return false;
    }
    if (!knownLoginEmail(colleague.email) && (fresh || !hasLocalPassword(authFile, colleague.email))) {
      setLocalPassword(authFile, colleague.email, INITIAL_TEAM_PASSWORD);
    }
    return true;
  }

  async function removeColleagueLogin(id: string) {
    if (!supabaseConfigError()) await supabaseAuthStore().deleteUser(id);
  }

  async function syncColleagueLogin(colleague: Colleague, previousEmail: string) {
    const from = String(previousEmail ?? '').trim().toLowerCase();
    const to = String(colleague.email ?? '').trim().toLowerCase();
    if (from && to && from !== to) {
      const auth = loadAuth();
      const current = auth.passwords?.[from];
      if (current) {
        auth.passwords = { ...(auth.passwords ?? {}), [to]: current };
        delete auth.passwords[from];
        saveAuth(auth);
      }
    }
    if (!supabaseConfigError()) {
      const updated = await supabaseAuthStore().updateUser(colleague);
      if (!updated) await ensureColleagueLogin(colleague, false);
    }
  }

  function dropBirthday(id: string, name: string) {
    const label = name.trim().toLowerCase();
    const events = loadEvents().filter((item) => {
      if (item.type !== 'aniversario') return true;
      if (item.personId === id) return false;
      return !label || item.personName.trim().toLowerCase() !== label;
    });
    saveEvents(events);
    try {
      const file = path.join(dir, 'institution.json');
      const store = JSON.parse(fs.readFileSync(file, 'utf8')) as { people?: Record<string, { ramal?: string; birthDate?: string; onboarded?: boolean }> };
      const person = store.people?.[id];
      if (!person?.birthDate) return;
      delete person.birthDate;
      if (!person.ramal && !person.onboarded) delete store.people?.[id];
      fs.writeFileSync(file, JSON.stringify(store));
    } catch {
      /* a instituição ainda não tem essa pessoa */
    }
  }

  type FeedChange = {
    store: FeedStore;
    skip?: boolean;
    post?: FeedPost;
    duplicate?: FeedPost;
    already?: boolean;
    missing?: boolean;
    forbidden?: boolean;
    badOption?: boolean;
    closed?: boolean;
    badBody?: boolean;
    saved?: string[];
    repost?: Repost;
    added?: boolean;
    comment?: Comment;
  };

  async function applyFeed(res: ServerResponse, mutator: (feed: FeedStore) => FeedChange | Promise<FeedChange>) {
    const result = await mural.mutate(mutator as never);
    if (storageFailed(result)) {
      failFeed(res);
      return null;
    }
    return result as FeedChange;
  }

  async function accountFrom(req: IncomingMessage) {
    return await resolveRequestUser(req, authFile, directoryAccounts()) ?? (LOGIN_REQUIRED ? null : accounts[0]);
  }

  function openPost(feed: FeedStore, id: string, user: Account) {
    const post = feed.posts.find((item) => item.id === id);
    return post && canSeePost(post, user) ? post : null;
  }

  function applySharedMood(userId: string, emoji: string, visibility: 'team' | 'management' | 'self', postId: string) {
    const file = path.join(dir, 'institution.json');
    let store: { moods?: Record<string, unknown> } = {};
    try {
      store = JSON.parse(fs.readFileSync(file, 'utf8')) as { moods?: Record<string, unknown> };
    } catch {
      store = {};
    }
    const moods = store.moods ?? {};
    const current = moods[userId];
    if (current && typeof current === 'object' && (current as { postId?: string }).postId === postId) return;
    const previous = current && typeof current === 'object' ? current as { emoji?: string; visibility?: string; shared?: string } : null;
    const shared = typeof current === 'string'
      ? current
      : previous?.visibility === 'team'
        ? String(previous.emoji ?? previous.shared ?? '')
        : String(previous?.shared ?? '');
    moods[userId] = {
      emoji,
      visibility,
      shared: visibility === 'team' ? emoji : shared,
      postId,
    };
    store.moods = moods;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(store, null, 2));
  }

  function rememberVoter(post: FeedPost, user: Account, active: boolean) {
    post.voteNames = post.voteNames ?? {};
    post.voteAvatars = post.voteAvatars ?? {};
    post.voteOrder = (post.voteOrder ?? []).filter((id) => id !== user.id);
    if (!active) {
      delete post.voteNames[user.id];
      delete post.voteAvatars[user.id];
      return;
    }
    post.voteNames[user.id] = user.name;
    post.voteAvatars[user.id] = user.avatar;
    post.voteOrder.push(user.id);
  }

  function voterRows(post: FeedPost, photos: Record<string, string> = {}) {
    const names = post.voteNames ?? {};
    const avatars = post.voteAvatars ?? {};
    const rows: { optionId: string; name: string; avatar: string; userId: string }[] = [];
    if (post.pollMultiple) {
      for (const [userId, picked] of Object.entries(post.voteSets ?? {})) {
        for (const optionId of picked) {
          const stored = avatars[userId] || accounts.find((item) => item.id === userId)?.avatar || '';
          rows.push({ optionId, userId, name: names[userId] || 'Alguém', avatar: liveAvatar(photos, userId, stored) });
        }
      }
    } else {
      for (const [userId, optionId] of Object.entries(post.votes ?? {})) {
        const stored = avatars[userId] || accounts.find((item) => item.id === userId)?.avatar || '';
        rows.push({ optionId, userId, name: names[userId] || 'Alguém', avatar: liveAvatar(photos, userId, stored) });
      }
    }
    const order = post.voteOrder ?? [];
    rows.sort((a, b) => {
      const left = order.indexOf(a.userId);
      const right = order.indexOf(b.userId);
      return (left < 0 ? 0 : left) - (right < 0 ? 0 : right);
    });
    return rows.map(({ optionId, name, avatar, userId }) => ({ optionId, name, avatar, userId }));
  }

  function publicPost(post: FeedPost, user: Account, savedIds: string[], photos = readProfilePhotos(dir)) {
    const userId = user.id;
    const reactions = reactionsOf(post);
    const mine = reactions.find((item) => item.userId === userId);
    const images = post.images?.length ? post.images : post.kind === 'image' && post.image ? [post.image] : [];
    return {
      id: post.id,
      kind: post.kind,
      author: post.author,
      authorId: post.authorId,
      role: post.role,
      department: post.department,
      avatar: liveAvatar(photos, post.authorId, post.avatar),
      time: formatWhen(post.createdAt) || post.time,
      body: post.body,
      image: images[0],
      images,
      blocks: post.blocks,
      attachment: post.attachment,
      attachments: post.attachments?.length ? post.attachments : (post.attachment ? [post.attachment] : undefined),
      likes: typeof post.likes === 'number' ? post.likes : reactions.length,
      liked: reactions.some((item) => item.userId === userId && item.kind === 'like'),
      reaction: mine?.kind ?? null,
      myReactions: [...new Set(reactions.filter((item) => item.userId === userId).map((item) => item.kind))],
      reactors: reactions.map((item) => ({ name: item.name, kind: item.kind })),
      shares: post.shares,
      shared: false,
      commentsOpen: false,
      comments: (Array.isArray(post.comments) ? post.comments : []).map((comment) => ({
        id: comment.id,
        author: comment.author,
        authorId: comment.authorId,
        avatar: liveAvatar(photos, comment.authorId, comment.avatar),
        body: comment.body,
        time: formatWhen(comment.createdAt) || comment.time,
        likes: comment.likedBy?.length ?? comment.likes,
        liked: (comment.likedBy ?? []).includes(userId),
        media: comment.media,
        ...(comment.blocks?.length ? { blocks: comment.blocks } : {}),
        replyTo: comment.replyTo,
        createdAt: comment.createdAt,
      })),
      bannerTitle: post.bannerTitle,
      journalHref: post.journalHref,
      journalCategory: post.journalCategory,
      journalExcerpt: post.journalExcerpt,
      recognizedName: post.recognizedName,
      recognizedBy: post.recognizedBy,
      receivedRecognition: post.receivedRecognition,
      caption: post.caption,
      comment: post.comment,
      tag: post.tag,
      poll: post.poll,
      pollMultiple: Boolean(post.pollMultiple),
      pollShowVoters: Boolean(post.pollShowVoters),
      pollVoters: post.pollShowVoters ? voterRows(post, photos) : undefined,
      pollClosesAt: post.pollClosesAt,
      pollClosed: Boolean(post.pollClosesAt && Date.parse(post.pollClosesAt) <= Date.now()),
      votedId: post.votes?.[userId] ?? null,
      votedIds: post.voteSets?.[userId] ?? (post.votes?.[userId] ? [post.votes[userId]] : []),
      eventWhen: post.eventWhen,
      eventWhere: post.eventWhere,
      saved: savedIds.includes(post.id),
      createdAt: post.createdAt,
      audience: post.audience === 'management' ? 'management' : undefined,
      mood: canSeeMood(post, user) ? post.mood : undefined,
      moodAudience: post.authorId === user.id ? post.moodAudience : undefined,
      shareMood: post.authorId === user.id ? post.shareMood : undefined,
    };
  }

  async function muralUser(req: IncomingMessage) {
    if (!LOGIN_REQUIRED) {
      const demo = String(req.headers['x-unica-demo'] ?? '');
      if (demo === 'helena') return helena;
      if (demo === 'matheus') return accounts[0];
    }
    return accountFrom(req);
  }

  const feedbackFile = path.join(dir, 'feedbacks.json');

  type ChatMedia = { kind: 'img' | 'vid' | 'aud'; url: string; dur?: number };
  type ChatGif = { titulo: string; cores?: string; url?: string };
  type ChatPoll = { q: string; options: { id: string; label: string; votes: string[] }[] };
  type ChatBlock =
    | { type: 'text'; text: string }
    | { type: 'image'; url: string; display?: 'sticker' | 'gif' }
    | { type: 'video' | 'audio' | 'document'; url: string; name: string; duration?: number }
    | { type: 'poll' };
  type ChatReply = {
    id: string;
    authorId: string;
    a: string;
    time: string;
    text: string;
    media: ChatMedia[];
    rx: Record<string, string[]>;
    kids: ChatReply[];
    sticker?: string;
    gif?: ChatGif;
    edited?: boolean;
    blocks?: ChatBlock[];
    poll?: ChatPoll;
    pollMultiple?: boolean;
    pollShowVoters?: boolean;
    pollClosesAt?: string;
  };
  type ChatMessage = {
    id: number;
    authorId: string;
    a: string;
    text: string;
    media: ChatMedia[];
    rx: Record<string, string[]>;
    rep: ChatReply[];
    edited?: boolean;
    sticker?: string;
    gif?: ChatGif;
    poll?: ChatPoll;
    blocks?: ChatBlock[];
    pollMultiple?: boolean;
    pollShowVoters?: boolean;
    pollClosesAt?: string;
  };
  type ChatAnnouncement = { on: boolean; days: number[]; dates: string[]; msg: string };

  function cleanRx(value: unknown) {
    const out: Record<string, string[]> = {};
    if (!value || typeof value !== 'object') return out;
    for (const [emoji, names] of Object.entries(value as Record<string, unknown>).slice(0, 400)) {
      const mark = [...emoji].slice(0, 32).join('');
      if (!mark || !Array.isArray(names)) continue;
      const list = [...new Set(names.filter((name): name is string => typeof name === 'string' && name.trim().length > 0 && name.length <= 80))].slice(0, 80);
      if (list.length) out[mark] = list;
    }
    return out;
  }

  function cleanChatMedia(value: unknown): ChatMedia[] {
    if (!Array.isArray(value)) return [];
    return value.slice(0, 6).flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const row = item as Record<string, unknown>;
      const kind = row.kind === 'img' || row.kind === 'vid' || row.kind === 'aud' ? row.kind : null;
      const url = String(row.url ?? '');
      if (!kind || url.length < 12 || url.length > 1_800_000) return [];
      if (!url.startsWith('data:image/') && !url.startsWith('data:video/') && !url.startsWith('data:audio/')) return [];
      const dur = Number(row.dur);
      return [{ kind, url, ...(Number.isFinite(dur) && dur > 0 ? { dur: Math.round(Math.min(dur, 3600)) } : {}) }];
    });
  }

  function cleanSticker(value: unknown) {
    const text = String(value ?? '').trim();
    if (/^\/figurinhas\/[a-z0-9-]+\.png$/.test(text)) return text;
    return [...text].slice(0, 8).join('').trim();
  }

  function cleanGif(value: unknown): ChatGif | undefined {
    if (!value || typeof value !== 'object') return undefined;
    const row = value as Record<string, unknown>;
    const url = gifMediaUrl(row.url);
    const titulo = clip(row.titulo || row.title, 80).trim();
    if (url) return { titulo: titulo || 'GIF', url };
    if (!titulo) return undefined;
    const cores = clip(row.cores, 48).trim();
    return cores ? { titulo, cores } : { titulo };
  }

  function allowedMediaUrl(value: unknown) {
    const url = String(value ?? '').trim();
    if (/^\/figurinhas\/[a-z0-9-]+\.png$/.test(url)) return url;
    if (/^\/api\/stickers\/stk-[a-f0-9]{16}$/.test(url)) return url;
    if (/^\/api\/uploads\/up-[a-f0-9]{16}$/.test(url)) return url;
    const gif = gifMediaUrl(url);
    if (gif) return gif;
    if ((url.startsWith('data:image/') || url.startsWith('data:video/') || url.startsWith('data:audio/') || url.startsWith('data:application/')) && url.length >= 12 && url.length <= 1_800_000) return url;
    return '';
  }

  function cleanChatBlocks(value: unknown): ChatBlock[] {
    if (!Array.isArray(value)) return [];
    const blocks: ChatBlock[] = [];
    for (const item of value.slice(0, 40)) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      if (row.type === 'text') {
        const text = clip(row.text, 1500);
        if (text.trim() || text.includes('\n')) blocks.push({ type: 'text', text });
      } else if (row.type === 'image') {
        const url = allowedMediaUrl(row.url);
        if (!url) continue;
        const display = row.display === 'sticker' || row.display === 'gif' ? row.display : undefined;
        blocks.push({ type: 'image', url, ...(display ? { display } : {}) });
      } else if (row.type === 'video' || row.type === 'audio' || row.type === 'document') {
        const url = allowedMediaUrl(row.url);
        if (!url) continue;
        const name = clip(row.name, 120).trim() || 'Arquivo';
        const duration = Number(row.duration);
        blocks.push({ type: row.type, url, name, ...(Number.isFinite(duration) && duration > 0 ? { duration: Math.round(Math.min(duration, 3600)) } : {}) });
      } else if (row.type === 'poll' && !blocks.some((block) => block.type === 'poll')) {
        blocks.push({ type: 'poll' });
      }
    }
    return blocks;
  }

  function cleanFlags(row: Record<string, unknown>) {
    const closes = clip(row.pollClosesAt, 40).trim();
    const zoned = /[zZ]|[+-]\d{2}:\d{2}$/.test(closes);
    const parsed = Date.parse(closes);
    const close = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(closes)
      ? (zoned && Number.isFinite(parsed) ? new Date(parsed).toISOString() : closes.slice(0, 16))
      : '';
    return {
      ...(row.pollMultiple === true ? { pollMultiple: true as const } : {}),
      ...(row.pollShowVoters === true ? { pollShowVoters: true as const } : {}),
      ...(close ? { pollClosesAt: close } : {}),
    };
  }

  function attachPoll<T extends ChatMessage | ChatReply>(base: T, source: { poll?: ChatPoll; pollMultiple?: boolean; pollShowVoters?: boolean; pollClosesAt?: string }): T {
    const { poll: _poll, pollMultiple: _multiple, pollShowVoters: _show, pollClosesAt: _closes, ...rest } = base;
    return {
      ...(rest as T),
      ...(source.poll ? { poll: source.poll } : {}),
      ...(source.pollMultiple ? { pollMultiple: true } : {}),
      ...(source.pollShowVoters ? { pollShowVoters: true } : {}),
      ...(source.pollClosesAt ? { pollClosesAt: source.pollClosesAt } : {}),
    };
  }

  function cleanReply(value: unknown, user: Account, fallbackId: string): ChatReply | null {
    if (!value || typeof value !== 'object') return null;
    const row = value as Record<string, unknown>;
    const id = clip(row.id, 40).trim() || fallbackId;
    const text = clip(row.text, 1500);
    const sticker = cleanSticker(row.sticker);
    const gif = cleanGif(row.gif);
    const media = cleanChatMedia(row.media);
    const blocks = cleanChatBlocks(row.blocks);
    const poll = cleanPoll(row.poll);
    const kids = Array.isArray(row.kids) ? row.kids.slice(0, 40).flatMap((kid, index) => {
      const next = cleanReply(kid, user, `${id}.${index + 1}`);
      return next ? [next] : [];
    }) : [];
    if (!text.trim() && !sticker && !gif && !media.length && !kids.length && !blocks.length && !poll) return null;
    return {
      id,
      authorId: clip(row.authorId, 80).trim() || user.id,
      a: clip(row.a, 80).trim() || user.name,
      time: clip(row.time, 8),
      text,
      media,
      rx: cleanRx(row.rx),
      kids,
      ...(sticker ? { sticker } : {}),
      ...(gif ? { gif } : {}),
      ...(row.edited === true ? { edited: true } : {}),
      ...(blocks.length ? { blocks } : {}),
      ...(poll ? { poll, ...cleanFlags(row) } : {}),
    };
  }

  function cleanPoll(value: unknown): ChatPoll | undefined {
    if (!value || typeof value !== 'object') return undefined;
    const row = value as Record<string, unknown>;
    const q = clip(row.q, 140).trim();
    if (!q || !Array.isArray(row.options)) return undefined;
    const options = row.options.slice(0, 6).flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const option = item as Record<string, unknown>;
      const id = clip(option.id, 20).trim();
      const label = clip(option.label, 60).trim();
      if (!id || !label) return [];
      const votes = Array.isArray(option.votes)
        ? [...new Set(option.votes.filter((name): name is string => typeof name === 'string' && name.trim().length > 0 && name.length <= 80))].slice(0, 80)
        : [];
      return [{ id, label, votes }];
    });
    if (options.length < 2) return undefined;
    return { q, options };
  }

  function pollCloseTime(closesAt?: string) {
    const text = String(closesAt ?? '').trim();
    if (!text) return Number.NaN;
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(?:\.\d+)?)?$/.test(text)) return new Date(text).getTime();
    return Date.parse(text);
  }

  function pollIsClosed(closesAt?: string) {
    if (!closesAt) return false;
    const time = pollCloseTime(closesAt);
    return Number.isFinite(time) && time <= Date.now();
  }

  function mergePoll(incoming: ChatPoll | undefined, stored: ChatPoll | undefined, userName: string, owner: boolean): ChatPoll | undefined {
    if (owner) {
      if (!incoming) return undefined;
      if (!stored) return incoming;
      return {
        q: incoming.q,
        options: incoming.options.map((option) => {
          const previous = stored.options.find((item) => item.id === option.id);
          const others = (previous?.votes ?? []).filter((name) => name !== userName);
          const mine = option.votes.includes(userName) ? [userName] : [];
          return { ...option, votes: [...others, ...mine] };
        }),
      };
    }
    if (!stored) return incoming;
    if (!incoming) return stored;
    return {
      q: stored.q,
      options: stored.options.map((option) => {
        const next = incoming.options.find((item) => item.id === option.id);
        const others = option.votes.filter((name) => name !== userName);
        const mine = next?.votes.includes(userName) ? [userName] : [];
        return { ...option, votes: [...others, ...mine] };
      }),
    };
  }

  function cleanMessage(value: unknown, user: Account, index: number): ChatMessage | null {
    if (!value || typeof value !== 'object') return null;
    const row = value as Record<string, unknown>;
    const rawId = Number(row.id);
    const id = Number.isInteger(rawId) && rawId > 0 && rawId < 1_000_000_000 ? rawId : index + 1;
    const text = clip(row.text, 1500);
    const media = cleanChatMedia(row.media);
    const rep = Array.isArray(row.rep) ? row.rep.slice(0, 80).flatMap((item, replyIndex) => {
      const next = cleanReply(item, user, `${id}.${replyIndex + 1}`);
      return next ? [next] : [];
    }) : [];
    const sticker = cleanSticker(row.sticker);
    const gif = cleanGif(row.gif);
    const poll = cleanPoll(row.poll);
    const blocks = cleanChatBlocks(row.blocks);
    if (!text.trim() && !media.length && !rep.length && !sticker && !gif && !poll && !blocks.length) return null;
    return {
      id,
      authorId: clip(row.authorId, 80).trim() || user.id,
      a: clip(row.a, 80).trim() || user.name,
      text,
      media,
      rx: cleanRx(row.rx),
      rep,
      ...(row.edited === true ? { edited: true } : {}),
      ...(sticker ? { sticker } : {}),
      ...(gif ? { gif } : {}),
      ...(blocks.length ? { blocks } : {}),
      ...(poll ? { poll, ...cleanFlags(row) } : {}),
    };
  }

  function mergeReactions(incoming: Record<string, string[]>, stored: Record<string, string[]> | undefined, userName: string) {
    const out: Record<string, string[]> = {};
    const keys = new Set([...Object.keys(stored || {}), ...Object.keys(incoming || {})]);
    for (const emoji of keys) {
      const others = ((stored && stored[emoji]) || []).filter((name) => name !== userName);
      const mine = (incoming[emoji] || []).includes(userName) ? [userName] : [];
      const names = [...others, ...mine];
      if (names.length) out[emoji] = names;
    }
    return out;
  }

  function mergeReplyList(incoming: ChatReply[], stored: ChatReply[], user: Account, removed: Set<string>, leader = false): ChatReply[] {
    const previous = new Map(stored.map((item) => [item.id, item]));
    const seen = new Set<string>();
    const merged: ChatReply[] = incoming.map((item): ChatReply => {
      seen.add(item.id);
      const old = previous.get(item.id);
      const rx = mergeReactions(item.rx, old?.rx, user.name);
      if (!old) return { ...item, authorId: user.id, a: user.name, rx };
      if (old.authorId !== user.id) {
        const closed = pollIsClosed(old.pollClosesAt);
        const poll = closed ? old.poll : mergePoll(item.poll, old.poll, user.name, false);
        return attachPoll(
          { ...old, rx, kids: mergeReplyList(item.kids, old.kids, user, removed, leader) },
          { poll, pollMultiple: old.pollMultiple, pollShowVoters: old.pollShowVoters, pollClosesAt: old.pollClosesAt },
        );
      }
      const poll = mergePoll(item.poll, old.poll, user.name, true);
      return attachPoll(
        { ...item, authorId: old.authorId, a: old.a, rx, kids: mergeReplyList(item.kids, old.kids, user, removed, leader) },
        { poll, pollMultiple: item.pollMultiple, pollShowVoters: item.pollShowVoters, pollClosesAt: item.pollClosesAt },
      );
    });
    for (const item of stored) {
      if (seen.has(item.id)) continue;
      if (removed.has(item.id) && (item.authorId === user.id || leader)) continue;
      merged.push(item);
    }
    return merged.slice(0, 80);
  }

  function emptyAnnouncement(): ChatAnnouncement {
    return { on: true, days: [], dates: [], msg: 'Quem enviar um feedback hoje ganha um bombom.' };
  }

  function cleanAnnouncement(value: unknown, fallback: ChatAnnouncement): ChatAnnouncement {
    if (!value || typeof value !== 'object') return fallback;
    const row = value as Record<string, unknown>;
    const days = Array.isArray(row.days)
      ? [...new Set(row.days.flatMap((day) => {
        const number = Number(day);
        return Number.isInteger(number) && number >= 0 && number <= 6 ? [number] : [];
      }))]
      : fallback.days;
    const dates = Array.isArray(row.dates)
      ? [...new Set(row.dates.filter((day): day is string => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)))].slice(0, 40)
      : fallback.dates;
    return {
      on: typeof row.on === 'boolean' ? row.on : fallback.on,
      days: dates.length ? [] : days,
      dates,
      msg: clip(row.msg, 200).trim() || fallback.msg,
    };
  }

  function picture(title: string, from: string, to: string) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="560"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="900" height="560" fill="url(#g)"/><circle cx="740" cy="120" r="120" fill="#fff" fill-opacity=".18"/><text x="48" y="300" font-family="sans-serif" font-size="52" font-weight="800" fill="#fff">${title}</text></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }

  function exampleMessages(): ChatMessage[] {
    return [
      {
        id: 1,
        authorId: 'ex-camila',
        a: 'Camila Souza',
        text: 'Quero agradecer o pessoal do atendimento. O curso mudou a forma como eu organizo o dia.',
        media: [],
        rx: { '💜': ['Helena Duarte', 'Lucas Pereira'], '👏': ['Bruno Almeida'] },
        rep: [
          {
            id: 'r1',
            authorId: 'ex-helena',
            a: 'Helena Duarte',
            time: '09:12',
            text: 'Que bom ler isso, Camila. Obrigada pelo carinho.',
            media: [],
            rx: { '❤️': ['Camila Souza'] },
            kids: [{
              id: 'r1a',
              authorId: 'ex-camila',
              a: 'Camila Souza',
              time: '09:20',
              text: '@Helena sempre!',
              media: [],
              rx: {},
              kids: [],
            }],
          },
        ],
      },
      {
        id: 2,
        authorId: 'ex-lucas',
        a: 'Lucas Pereira',
        text: 'Olha o resultado do projeto final da turma.',
        media: [{ kind: 'img', url: picture('Projeto final', '#7c5cf5', '#ec6fb0') }],
        rx: { '🤩': ['Camila Souza', 'Felipe Costa'] },
        rep: [{
          id: 'r2',
          authorId: 'ex-helena',
          a: 'Helena Duarte',
          time: '11:04',
          text: '',
          sticker: '👏',
          media: [],
          rx: {},
          kids: [],
        }],
      },
      {
        id: 3,
        authorId: 'ex-beatriz',
        a: 'Beatriz Nunes',
        text: 'A campanha desta semana ficou com essa cara.',
        media: [],
        gif: { titulo: 'Arrasou', cores: '#7c5cf5,#ec6fb0' },
        rx: { '🔥': ['Thiago Martins'] },
        rep: [{
          id: 'r3',
          authorId: 'ex-larissa',
          a: 'Larissa Rocha',
          time: '15:41',
          text: 'Ficou lindo.',
          gif: { titulo: 'Palmas', cores: '#3b82f6,#7c5cf5' },
          media: [],
          rx: {},
          kids: [],
        }],
      },
      {
        id: 4,
        authorId: 'ex-juliana',
        a: 'Juliana Fernandes',
        text: 'Antes de fechar a próxima conversa da equipe, escolham um horário.',
        media: [],
        rx: {},
        rep: [],
        poll: {
          q: 'Qual horário funciona melhor?',
          options: [
            { id: 'h9', label: '09h', votes: ['Camila Souza', 'Lucas Pereira'] },
            { id: 'h14', label: '14h', votes: ['Helena Duarte'] },
            { id: 'h16', label: '16h', votes: ['Bruno Almeida', 'Felipe Costa', 'Larissa Rocha'] },
          ],
        },
      },
    ];
  }

  function relabelReply(reply: ChatReply, id: string, used: Set<string>): ChatReply {
    let next = id;
    while (used.has(next)) next = `${next}x`;
    used.add(next);
    return {
      ...reply,
      id: next,
      kids: (reply.kids ?? []).map((kid, index) => relabelReply(kid, `${next}.${index + 1}`, used)),
    };
  }

  function placeExamples(messages: ChatMessage[]) {
    const authors = new Set(messages.map((item) => item.authorId));
    const missing = exampleMessages().filter((item) => !authors.has(item.authorId));
    if (!missing.length) return messages;
    let nextId = messages.reduce((max, item) => Math.max(max, item.id), 0);
    const used = new Set<string>();
    const collect = (list: ChatReply[] | undefined) => {
      for (const reply of list ?? []) {
        used.add(reply.id);
        collect(reply.kids);
      }
    };
    for (const message of messages) collect(message.rep);
    const added = missing.map((message) => {
      nextId += 1;
      return {
        ...message,
        id: nextId,
        rep: message.rep.map((reply, index) => relabelReply(reply, `ex${nextId}.${index + 1}`, used)),
      };
    });
    return [...messages, ...added];
  }

  function readLocalFeedbackChat() {
    try {
      const parsed = JSON.parse(fs.readFileSync(feedbackFile, 'utf8')) as { messages?: unknown; announcement?: unknown; seeded?: unknown; examples?: unknown; deletedIds?: unknown };
      return {
        messages: Array.isArray(parsed.messages) ? parsed.messages as ChatMessage[] : [],
        announcement: parsed.announcement,
        seeded: parsed.seeded === true,
        examples: parsed.examples === true,
        deletedIds: Array.isArray(parsed.deletedIds) ? parsed.deletedIds.map((id) => String(id)).filter(Boolean) : [],
      };
    } catch {
      return { messages: [] as ChatMessage[], announcement: null as unknown, seeded: false, examples: false, deletedIds: [] as string[] };
    }
  }

  function feedbackRichness(message: ChatMessage) {
    const replies = message.rep?.length ?? 0;
    const blocks = message.blocks?.length ?? 0;
    return replies * 10 + blocks + (message.text?.length ?? 0);
  }

  async function loadFeedbackChat() {
    const local = readLocalFeedbackChat();
    let remoteMessages: ChatMessage[] = [];
    let remoteAnnouncement: unknown = null;
    let remoteExamples = false;
    let remoteSeeded = false;
    let remoteDeleted: string[] = [];
    let remoteReady = false;
    try {
      const remote = await readDocument('feedbacks');
      const payload = remote && typeof remote === 'object' && 'payload' in remote ? (remote as { payload?: { messages?: unknown; announcement?: unknown; examples?: unknown; seeded?: unknown; deletedIds?: unknown } }).payload : null;
      if (payload && typeof payload === 'object') {
        remoteReady = true;
        remoteMessages = Array.isArray(payload.messages) ? payload.messages as ChatMessage[] : [];
        remoteAnnouncement = payload.announcement ?? null;
        remoteExamples = payload.examples === true;
        remoteSeeded = payload.seeded === true;
        remoteDeleted = Array.isArray(payload.deletedIds) ? payload.deletedIds.map((id) => String(id)).filter(Boolean) : [];
      }
    } catch {
      /* o arquivo local segue valendo */
    }
    const deletedIds = [...new Set([...(remoteReady ? remoteDeleted : []), ...local.deletedIds])];
    const blocked = new Set(deletedIds);
    const localById = new Map<number, ChatMessage>();
    for (const message of local.messages) {
      if (message && typeof message.id === 'number') localById.set(message.id, message);
    }
    const messages: ChatMessage[] = [];
    const seen = new Set<number>();
    const source = remoteReady ? remoteMessages : local.messages;
    for (const message of source) {
      if (!message || typeof message.id !== 'number' || seen.has(message.id) || blocked.has(String(message.id))) continue;
      const localMessage = localById.get(message.id);
      messages.push(!remoteReady && localMessage && feedbackRichness(localMessage) > feedbackRichness(message) ? localMessage : message);
      seen.add(message.id);
    }
    if (remoteReady) {
      for (const message of local.messages) {
        if (!message || typeof message.id !== 'number' || seen.has(message.id) || blocked.has(String(message.id))) continue;
        messages.push(message);
        seen.add(message.id);
      }
    }
    return {
      messages,
      announcement: remoteAnnouncement ?? local.announcement,
      seeded: remoteReady || remoteSeeded || local.seeded || messages.length > 0,
      examples: remoteReady || remoteExamples || local.examples,
      deletedIds,
    };
  }

  function saveFeedbackChat(store: { messages: ChatMessage[]; announcement: ChatAnnouncement; seeded?: boolean; examples?: boolean; deletedIds?: string[] }) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(feedbackFile, JSON.stringify({ ...store, seeded: store.seeded === true, examples: store.examples === true, deletedIds: store.deletedIds ?? [] }));
  }

  const recognitionFile = path.join(dir, 'recognition.json');
  const recognitionLikesFile = path.join(dir, 'recognition-likes.json');

  type RecognitionItem = {
    id: string;
    from: string;
    to: string;
    area: string;
    quote: string;
    when: string;
    likes: number;
    received?: boolean;
    caption?: string;
    comment?: string;
    photos?: string[];
    blocks?: unknown[];
    poll?: { id: string; label: string; votes: number }[];
    pollMultiple?: boolean;
    pollShowVoters?: boolean;
    pollClosesAt?: string;
    pollQuestion?: string;
    feedId?: string;
    toId?: string;
    fromId?: string;
  };

  function canSeeRecognitionItem(item: RecognitionItem, user: Account) {
    if (isLeader(user)) return true;
    if (item.toId === user.id || item.fromId === user.id) return true;
    if (item.toId && item.fromId) return false;
    return samePerson(item.to, user.name) || samePerson(item.from, user.name);
  }

  function cleanRecognitionItem(value: unknown): RecognitionItem | null {
    if (!value || typeof value !== 'object') return null;
    const row = value as Record<string, unknown>;
    const id = clip(row.id, 80).trim();
    const quote = clip(row.quote, 10000).trim() || clip(row.caption, 10000).trim();
    const from = clip(row.from, 80).trim();
    const to = clip(row.to, 80).trim();
    if (!id || !quote || !from || !to) return null;
    const photos = Array.isArray(row.photos) ? row.photos.filter((url): url is string => typeof url === 'string' && url.length > 0 && url.length <= 2000).slice(0, 8) : [];
    const poll = Array.isArray(row.poll) ? row.poll.flatMap((option, index) => {
      if (!option || typeof option !== 'object') return [];
      const item = option as Record<string, unknown>;
      const label = clip(item.label, 80).trim();
      if (!label) return [];
      const optionId = clip(item.id, 40).trim() || `opt-${index + 1}`;
      return [{ id: optionId, label, votes: Math.max(0, Math.min(9999, Number(item.votes) || 0)) }];
    }).slice(0, 8) : [];
    return {
      id,
      from,
      to,
      area: clip(row.area, 40).trim() || 'Gestão',
      quote,
      when: clip(row.when, 40).trim() || 'agora',
      likes: Math.max(0, Math.min(9999, Number(row.likes) || 0)),
      received: row.received === true,
      caption: clip(row.caption, 10000).trim() || undefined,
      comment: clip(row.comment, 2000).trim() || undefined,
      photos: photos.length ? photos : undefined,
      blocks: Array.isArray(row.blocks) ? row.blocks.slice(0, 24) : undefined,
      poll: poll.length >= 2 ? poll : undefined,
      pollMultiple: row.pollMultiple === true,
      pollShowVoters: row.pollShowVoters === true,
      pollClosesAt: typeof row.pollClosesAt === 'string' && Number.isFinite(pollCloseTime(row.pollClosesAt)) ? row.pollClosesAt : undefined,
      pollQuestion: clip(row.pollQuestion, 180).trim() || undefined,
      feedId: clip(row.feedId, 80).trim() || undefined,
      toId: clip(row.toId, 80).trim() || undefined,
      fromId: clip(row.fromId, 80).trim() || undefined,
    };
  }

  function readLocalRecognitionBoard() {
    try {
      const parsed = JSON.parse(fs.readFileSync(recognitionFile, 'utf8')) as { items?: unknown; deletedIds?: unknown };
      return {
        items: (Array.isArray(parsed.items) ? parsed.items : []).flatMap((item) => {
          const clean = cleanRecognitionItem(item);
          return clean ? [clean] : [];
        }),
        deletedIds: Array.isArray(parsed.deletedIds) ? parsed.deletedIds.filter((id): id is string => typeof id === 'string' && id.length > 0) : [],
      };
    } catch {
      return { items: [] as RecognitionItem[], deletedIds: [] as string[] };
    }
  }

  async function loadRecognitionBoard() {
    const local = readLocalRecognitionBoard();
    try {
      const remote = await readDocument('recognition');
      const payload = remote && typeof remote === 'object' && 'payload' in remote ? (remote as { payload?: { items?: unknown; deletedIds?: unknown; initialized?: unknown } }).payload : null;
      if (payload && typeof payload === 'object') {
        const deletedIds = [...new Set([
          ...local.deletedIds,
          ...(Array.isArray(payload.deletedIds) ? payload.deletedIds.filter((id): id is string => typeof id === 'string' && id.length > 0) : []),
        ])];
        const blocked = new Set(deletedIds);
        const byId = new Map<string, RecognitionItem>();
        for (const item of local.items) {
          if (!blocked.has(item.id)) byId.set(item.id, item);
        }
        for (const item of Array.isArray(payload.items) ? payload.items : []) {
          const clean = cleanRecognitionItem(item);
          if (clean && !blocked.has(clean.id)) byId.set(clean.id, clean);
        }
        const items = [...byId.values()];
        const next = {
          items,
          deletedIds,
          initialized: payload.initialized === true || items.length > 0 || deletedIds.length > 0,
        };
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(recognitionFile, JSON.stringify(next));
        return next;
      }
    } catch {
      /* o arquivo local segue valendo */
    }
    const blocked = new Set(local.deletedIds);
    return {
      items: local.items.filter((item) => !blocked.has(item.id)),
      deletedIds: local.deletedIds,
      initialized: local.items.length > 0 || local.deletedIds.length > 0,
    };
  }

  async function saveRecognitionBoard(store: { items: RecognitionItem[]; deletedIds: string[]; initialized?: boolean }) {
    const next = { items: store.items, deletedIds: store.deletedIds, initialized: true };
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(recognitionFile, JSON.stringify(next));
    try {
      await commitDocument('recognition', next);
    } catch {
      console.error('[unica] recognition write', 'failed');
    }
  }

  async function rememberRecognitionPost(post: { id?: string; kind?: string; body?: string; caption?: string; comment?: string; recognizedName?: string; recognizedBy?: string; author?: string; receivedRecognition?: boolean; images?: string[]; blocks?: unknown[] }) {
    if (post.kind !== 'recognition' || !post.id) return;
    const quote = String(post.body || post.caption || '').trim();
    const from = String(post.recognizedBy || post.author || '').trim();
    const to = String(post.recognizedName || '').trim();
    const item = cleanRecognitionItem({
      id: post.id,
      from,
      to,
      area: 'Gestão',
      quote,
      when: 'agora',
      likes: 0,
      received: post.receivedRecognition === true,
      caption: post.caption,
      comment: post.comment,
      photos: post.images,
      blocks: post.blocks,
    });
    if (!item) return;
    const current = await loadRecognitionBoard();
    if (current.deletedIds.includes(item.id)) return;
    const items = [item, ...current.items.filter((entry) => entry.id !== item.id)].slice(0, 400);
    await saveRecognitionBoard({ items, deletedIds: current.deletedIds, initialized: true });
  }

  function cleanRecognitionLikes(value: unknown) {
    const source = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    const likes: Record<string, string[]> = {};
    for (const [key, names] of Object.entries(source)) {
      const id = clip(key, 80).trim();
      if (!id || !Array.isArray(names) || Object.keys(likes).length >= 400) continue;
      const people = [...new Set(names.filter((item): item is string => typeof item === 'string').map((item) => clip(item, 80).trim()).filter(Boolean))].slice(0, 500);
      if (people.length) likes[id] = people;
    }
    return likes;
  }

  function readLocalRecognitionLikes() {
    try {
      const parsed = JSON.parse(fs.readFileSync(recognitionLikesFile, 'utf8')) as { likes?: unknown };
      return cleanRecognitionLikes(parsed.likes);
    } catch {
      return {};
    }
  }

  function mergeRecognitionLikes(local: Record<string, string[]>, remote: Record<string, string[]>) {
    const likes = { ...remote };
    for (const [id, people] of Object.entries(local)) {
      likes[id] = [...new Set([...(likes[id] ?? []), ...people])].slice(0, 500);
    }
    return likes;
  }

  async function loadRecognitionLikes() {
    const local = readLocalRecognitionLikes();
    try {
      const remote = await readDocument('recognition-likes');
      const payload = remote && typeof remote === 'object' && 'payload' in remote ? (remote as { payload?: { likes?: unknown } }).payload : null;
      if (payload && typeof payload === 'object') return mergeRecognitionLikes(local, cleanRecognitionLikes(payload.likes));
    } catch {
      /* o arquivo local segue valendo */
    }
    return local;
  }

  async function saveRecognitionLikes(likes: Record<string, string[]>) {
    const payload = { likes };
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(recognitionLikesFile, JSON.stringify(payload));
    try {
      await commitDocument('recognition-likes', payload);
    } catch {
      console.error('[unica] recognition likes write', 'failed');
    }
  }

  type LibraryDocument = {
    id: string;
    title: string;
    subtitle: string;
    description: string;
    category: string;
    system: string;
    author: string;
    authorId?: string;
    publishedAt: string;
    updatedAt: string;
    published: boolean;
    featured: boolean;
    fileName: string;
    fileType: string;
    fileUrl: string;
    fileSize: number;
    thumbnail: string;
    downloads: number;
    favorites: string[];
    pinnedAt?: string;
  };

  function cleanLibraryDocument(value: unknown): LibraryDocument | null {
    if (!value || typeof value !== 'object') return null;
    const row = value as Record<string, unknown>;
    const id = clip(row.id, 80).trim();
    const title = clip(row.title, 180).trim();
    const fileUrl = clip(row.fileUrl, 240).trim();
    const category = row.category === 'requerimentos' || row.category === 'navegacao' ? row.category : 'procedimentos';
    const system = row.system === 'prominas' ? 'prominas' : 'pincel';
    if (!id || !title || !/^\/api\/uploads\/up-[a-f0-9]{16}$/.test(fileUrl)) return null;
    const favorites = Array.isArray(row.favorites) ? row.favorites.filter((item): item is string => typeof item === 'string' && item.length > 0 && item.length <= 80).slice(0, 200) : [];
    const pinnedAt = clip(row.pinnedAt, 40).trim();
    const size = Number(row.fileSize);
    const downloads = Number(row.downloads);
    return {
      id,
      title,
      subtitle: clip(row.subtitle, 180).trim(),
      description: clip(row.description, 4000).trim(),
      category,
      system,
      author: clip(row.author, 80).trim() || 'Equipe',
      ...(clip(row.authorId, 80).trim() ? { authorId: clip(row.authorId, 80).trim() } : {}),
      publishedAt: clip(row.publishedAt, 40).trim() || new Date().toISOString(),
      updatedAt: clip(row.updatedAt, 40).trim() || new Date().toISOString(),
      published: row.published !== false,
      featured: row.featured === true,
      fileName: clip(row.fileName, 180).trim() || 'arquivo',
      fileType: clip(row.fileType, 120).trim() || 'application/octet-stream',
      fileUrl,
      fileSize: Number.isFinite(size) && size > 0 ? Math.round(size) : 0,
      thumbnail: clip(row.thumbnail, 240).trim(),
      downloads: Number.isFinite(downloads) && downloads > 0 ? Math.round(downloads) : 0,
      favorites,
      ...( /^\d{4}-\d{2}-\d{2}T/.test(pinnedAt) ? { pinnedAt } : {}),
    };
  }

  function readLibraryFile() {
    const file = path.join(dir, 'library.json');
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { documents?: unknown; deletedIds?: unknown; initialized?: unknown };
      return {
        documents: Array.isArray(parsed.documents) ? parsed.documents.flatMap((item) => {
          const clean = cleanLibraryDocument(item);
          return clean ? [clean] : [];
        }) : [],
        deletedIds: readDeletedIds(parsed.deletedIds),
        initialized: parsed.initialized === true,
      };
    } catch {
      return { documents: [] as LibraryDocument[], deletedIds: [] as string[], initialized: false };
    }
  }

  async function loadLibraryStore() {
    const local = readLibraryFile();
    try {
      const stored = await readDocument('library');
      const payload = stored && typeof stored === 'object' && 'payload' in stored ? (stored as { payload?: { documents?: unknown; deletedIds?: unknown; initialized?: unknown } }).payload : null;
      if (payload && typeof payload === 'object' && Array.isArray(payload.documents)) {
        const deletedIds = [...new Set([...local.deletedIds, ...readDeletedIds(payload.deletedIds)])];
        const blocked = new Set(deletedIds);
        const byId = new Map<string, LibraryDocument>();
        for (const item of [...local.documents, ...payload.documents]) {
          const clean = cleanLibraryDocument(item);
          if (clean && !blocked.has(clean.id)) byId.set(clean.id, clean);
        }
        const documents = [...byId.values()];
        return { documents: documents.slice(0, 200), deletedIds, initialized: payload.initialized === true || local.initialized || documents.length > 0 || deletedIds.length > 0 };
      }
    } catch {
      /* o arquivo local segue valendo */
    }
    const blocked = new Set(local.deletedIds);
    return { documents: local.documents.filter((item) => !blocked.has(item.id)).slice(0, 200), deletedIds: local.deletedIds, initialized: local.initialized || local.documents.length > 0 || local.deletedIds.length > 0 };
  }

  async function saveLibrary(documents: LibraryDocument[], deletedIds = readLibraryFile().deletedIds) {
    const payload = { documents, deletedIds: [...new Set(deletedIds)], initialized: true };
    const file = path.join(dir, 'library.json');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(payload));
    try {
      await commitDocument('library', payload);
    } catch {
      console.error('[unica] library write', 'failed');
    }
  }

  function cleanActivity(value: unknown) {
    if (!value || typeof value !== 'object') return null;
    const row = value as Record<string, unknown>;
    const id = clip(row.id, 80).trim();
    const title = clip(row.title, 180).trim();
    const status = clip(row.status, 20);
    const priority = clip(row.priority, 20);
    const origin = clip(row.origin, 20);
    if (!id || !title) return null;
    if (!['todo', 'in_progress', 'done'].includes(status)) return null;
    if (!['high', 'medium', 'low'].includes(priority)) return null;
    if (origin !== 'mine' && origin !== 'leadership') return null;
    return {
      id,
      title,
      description: clip(row.description, 4000),
      status,
      priority,
      category: clip(row.category, 80).trim() || 'Atendimento',
      source: clip(row.source, 80).trim() || 'Pessoal',
      origin,
      channel: row.channel === 'email' || row.channel === 'ligacao' || row.channel === 'chat' ? row.channel : null,
      channels: Array.isArray(row.channels) ? row.channels.filter((item) => item === 'email' || item === 'ligacao' || item === 'chat').slice(0, 3) : null,
      assignee: clip(row.assignee, 80).trim() || 'Equipe',
      ownerId: clip(row.ownerId, 80).trim() || undefined,
      ownerName: clip(row.ownerName, 80).trim() || undefined,
      dueDate: typeof row.dueDate === 'string' ? row.dueDate.slice(0, 10) : null,
      completedOn: typeof row.completedOn === 'string' ? row.completedOn.slice(0, 10) : null,
      position: Number.isFinite(Number(row.position)) ? Number(row.position) : 0,
      createdAt: clip(row.createdAt, 40) || new Date().toISOString(),
      updatedAt: clip(row.updatedAt, 40) || new Date().toISOString(),
    };
  }

  function readActivityFile() {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(dir, 'activities.json'), 'utf8')) as { activities?: unknown; categories?: unknown; deletedIds?: unknown; initialized?: unknown };
      return {
        activities: (Array.isArray(parsed.activities) ? parsed.activities : []).flatMap((item) => {
          const clean = cleanActivity(item);
          return clean ? [clean] : [];
        }),
        categories: Array.isArray(parsed.categories) ? parsed.categories.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).slice(0, 40) : [],
        deletedIds: readDeletedIds(parsed.deletedIds),
        initialized: parsed.initialized === true,
      };
    } catch {
      return { activities: [] as NonNullable<ReturnType<typeof cleanActivity>>[], categories: [] as string[], deletedIds: [] as string[], initialized: false };
    }
  }

  async function loadActivities() {
    const local = readActivityFile();
    try {
      const remote = await readDocument('activities');
      const payload = remote && typeof remote === 'object' && 'payload' in remote ? (remote as { payload?: { activities?: unknown; categories?: unknown; deletedIds?: unknown; initialized?: unknown } }).payload : null;
      if (payload && typeof payload === 'object' && (payload.initialized || Array.isArray(payload.activities))) {
        const deletedIds = [...new Set([...local.deletedIds, ...readDeletedIds(payload.deletedIds)])];
        const blocked = new Set(deletedIds);
        const byId = new Map<string, NonNullable<ReturnType<typeof cleanActivity>>>();
        for (const item of [...local.activities, ...(Array.isArray(payload.activities) ? payload.activities : [])]) {
          const clean = cleanActivity(item);
          if (!clean || blocked.has(clean.id)) continue;
          const previous = byId.get(clean.id);
          if (!previous || Date.parse(clean.updatedAt || '') >= Date.parse(previous.updatedAt || '')) byId.set(clean.id, clean);
        }
        const activities = [...byId.values()];
        return {
          activities,
          categories: Array.isArray(payload.categories) ? payload.categories.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).slice(0, 40) : local.categories,
          deletedIds,
          initialized: payload.initialized === true || local.initialized || activities.length > 0 || deletedIds.length > 0,
        };
      }
    } catch {
      /* o arquivo local segue valendo */
    }
    const blocked = new Set(local.deletedIds);
    return { ...local, activities: local.activities.filter((item) => !blocked.has(item.id)), initialized: local.initialized || local.activities.length > 0 || local.deletedIds.length > 0 };
  }

  async function saveActivities(store: { activities: unknown[]; categories: string[]; deletedIds: string[] }) {
    const payload = { ...store, initialized: true };
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'activities.json'), JSON.stringify(payload));
    try {
      const saved = await commitDocument('activities', payload);
      if (process.env.VERCEL && !saved) {
        console.error('[unica] activities write', 'failed');
        return false;
      }
      return true;
    } catch {
      console.error('[unica] activities write', 'failed');
      return !process.env.VERCEL;
    }
  }

  async function keepFeedbackChat(store: { messages: ChatMessage[]; announcement: ChatAnnouncement; seeded?: boolean; examples?: boolean; deletedIds?: string[] }) {
    saveFeedbackChat(store);
    try {
      await commitDocument('feedbacks', { ...store, seeded: store.seeded === true, examples: store.examples === true, deletedIds: store.deletedIds ?? [] });
    } catch {
      console.error('[unica] feedbacks write', 'failed');
    }
  }

  return async (req, res, next) => {
    const incoming = String(req.url ?? '');
    if (incoming.includes('nested=')) {
      const current = incoming.startsWith('http') ? new URL(incoming) : new URL(incoming, 'http://internal');
      const nested = current.searchParams.get('nested');
      if (nested) {
        current.searchParams.delete('nested');
        const nestedPath = `/${nested.replace(/^\/+/, '')}`;
        const restored = (nestedPath.startsWith('/api/') ? nestedPath : `/api${nestedPath}`).replace(/\/+$/, '') || '/';
        const query = current.searchParams.toString();
        req.url = `${restored}${query ? `?${query}` : ''}`;
      }
    }
    const url = req.url?.split('?')[0] ?? '';
    const feedRoute = url === '/api/feed' || url.startsWith('/api/feed/');
    const uploadRoute = url.startsWith('/api/uploads');
    const photoRoute = url.startsWith('/api/photos');
    const celebrationRoute = url === '/api/celebrations' || url.startsWith('/api/celebrations/');
    const gifRoute = url === '/api/gifs';
    const stickerRoute = url === '/api/stickers' || url.startsWith('/api/stickers/');
    const goalsRoute = url === '/api/goals' || url.startsWith('/api/goals/');
    const journalRoute = url === '/api/journal' || url === '/api/journal/saved';
    const feedbackChatRoute = url === '/api/feedbacks';
    const libraryRoute = url === '/api/library' || url.startsWith('/api/library/');
    const activitiesRoute = url === '/api/activities';
    const recognitionLikeRoute = url === '/api/recognition/likes';
    const recognitionBoardRoute = url === '/api/recognition';
    const birthdayRoute = url === '/api/birthday-card' || url.startsWith('/api/birthday-card/');
    const profilePhotoRoute = url === '/api/profile-photo' || url === '/api/profile-photos';
    const notificationRoute = url === '/api/notifications' || url.startsWith('/api/notifications/');
    if (!url.startsWith('/api/login') && !url.startsWith('/api/session') && !url.startsWith('/api/logout') && url !== '/api/account' && url !== '/api/first-access' && !feedRoute && !uploadRoute && !photoRoute && !celebrationRoute && !gifRoute && !stickerRoute && !goalsRoute && !journalRoute && !feedbackChatRoute && !libraryRoute && !activitiesRoute && !recognitionLikeRoute && !recognitionBoardRoute && !birthdayRoute && !profilePhotoRoute && !notificationRoute && !url.startsWith('/api/reposts') && !url.startsWith('/api/document-favorites') && !url.startsWith('/api/colleagues') && !url.startsWith('/api/password-resets') && !url.startsWith('/api/events')) {
      return next();
    }
    try {
      if (req.method === 'POST' && url === '/api/login') {
        let body: { email?: string; password?: string } = {};
        try {
          body = JSON.parse((await readBody(req)).toString('utf8') || '{}') as { email?: string; password?: string };
        } catch {
          applyAuthResult(res, { status: 400, body: { error: 'fields' } });
          return;
        }
        const loginId = normalizeLoginId(body.email ?? '');
        const member = findTeamAccount(dir, loginId);
        if (member && !knownLoginEmail(member.email) && (!hasLocalPassword(authFile, member.email) || localPasswordMatches(authFile, member.email, PREVIOUS_TEAM_PASSWORD))) {
          setLocalPassword(authFile, member.email, INITIAL_TEAM_PASSWORD);
        }
        applyAuthResult(res, await performLogin(createLocalStore(authFile, directoryAccounts()), body));
        return;
      }

      if (req.method === 'GET' && url === '/api/session') {
        applyAuthResult(res, await performSession(createLocalStore(authFile, directoryAccounts()), req.headers.cookie));
        return;
      }

      if (req.method === 'POST' && url === '/api/logout') {
        applyAuthResult(res, await performLogout(createLocalStore(authFile, directoryAccounts()), req.headers.cookie));
        return;
      }

      if (req.method === 'POST' && url === '/api/account') {
        let body: { current?: string; next?: string } = {};
        try {
          body = JSON.parse((await readBody(req)).toString('utf8') || '{}') as { current?: string; next?: string };
        } catch {
          applyAuthResult(res, { status: 400, body: { error: 'fields' } });
          return;
        }
        applyAuthResult(res, await performPasswordChange(createLocalStore(authFile, directoryAccounts()), body));
        return;
      }

      if (url === '/api/first-access') {
        const user = await accountFrom(req);
        await respondFirstAccess(req, res, {
          dir,
          user,
          setPassword: async (account, password) => persistAccountPassword(account, password, dir),
          persist: async () => {
            if (!process.env.VERCEL) return true;
            try {
              const payload = JSON.parse(fs.readFileSync(path.join(dir, 'institution.json'), 'utf8')) as unknown;
              if (!payload || typeof payload !== 'object') return fs.existsSync(path.join(dir, 'first-access.json'));
              await commitDocument('institution', payload);
              return true;
            } catch {
              return fs.existsSync(path.join(dir, 'institution.json')) || fs.existsSync(path.join(dir, 'first-access.json'));
            }
          },
          readDone: async (folder) => {
            const done = await readFirstAccessPeople(folder);
            const email = String(user?.email ?? '').trim().toLowerCase();
            if (!email || !user?.id) return done;
            if (!(await hasPasswordRecord(folder, email))) return done;
            const current = done[user.id] || done[email] || { birthDate: '', onboarded: true };
            return { ...done, [user.id]: { ...current, onboarded: true }, [email]: { ...(done[email] || current), onboarded: true } };
          },
          writeDone: saveFirstAccessPerson,
        });
        return;
      }

      if (stickerRoute) {
        const handled = await handleStickerRequest(req, res, url, dir, await muralUser(req));
        if (!handled) send(res, 404, { error: 'missing' });
        return;
      }

      if (photoRoute) {
        await handlePhoto(req, res, url, dir);
        return;
      }

      const user = (feedRoute || uploadRoute || celebrationRoute || gifRoute || goalsRoute || journalRoute || birthdayRoute || feedbackChatRoute || libraryRoute || activitiesRoute || profilePhotoRoute || recognitionBoardRoute || recognitionLikeRoute || notificationRoute) ? await muralUser(req) : await accountFrom(req);
      if (goalsRoute) {
        if (!user) return send(res, 401, { error: 'unauthorized' });
        const auth = loadAuth();
        await handleGoals(req, res, user, dir, liveRoster(auth), [], send, readBody);
        return;
      }
      if (!user) return send(res, 401, { error: 'unauthorized' });
      if (req.method === 'GET' && gifRoute) {
        const params = new URL(req.url ?? '', 'http://internal').searchParams;
        const result = await searchGifs(params.get('q') ?? '');
        send(res, result.status, result.body);
        return;
      }
      if (celebrationRoute) {
        await handleCelebrations(req, res, url, user, dir, isLeader(user));
        return;
      }
      if (birthdayRoute) {
        const births = new Map<string, { month: number; day: number }>();
        const rememberBirth = (id: string, value: string) => {
          const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
          if (!id || !match || births.has(id)) return;
          births.set(id, { month: Number(match[2]) - 1, day: Number(match[3]) });
        };
        const celebrationId = (name: string) => {
          if (name === 'Matheus Larrie') return '1';
          if (name === 'Helena Duarte') return 'helena';
          return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        };
        const events = (await loadEventsDurable()).events;
        for (const event of events) {
          if (event.type !== 'aniversario') continue;
          if (event.personId) rememberBirth(event.personId, event.date);
          if (event.personName) rememberBirth(celebrationId(event.personName), event.date);
        }
        try {
          const institution = JSON.parse(fs.readFileSync(path.join(dir, 'institution.json'), 'utf8')) as { people?: Record<string, { birthDate?: string }> };
          const roster = liveRoster(loadAuth());
          for (const [id, person] of Object.entries(institution.people ?? {})) {
            const birthDate = String(person.birthDate ?? '');
            rememberBirth(id, birthDate);
            const name = roster.find((item) => item.id === id)?.name ?? '';
            if (name) rememberBirth(celebrationId(name), birthDate);
          }
        } catch {
          /* a instituição ainda não tem aniversários */
        }
        await handleBirthdayCard(req, res, url, user, dir, (personId) => births.get(personId) ?? null);
        return;
      }

      if (uploadRoute) {
        await handleUpload(req, res, url, user.id, dir);
        return;
      }

      if (notificationRoute) {
        if (!user) return send(res, 401, { error: 'auth' });
        if (req.method === 'GET' && url === '/api/notifications') {
          send(res, 200, await listNotifications(dir, user.id));
          return;
        }
        if (req.method === 'POST' && url === '/api/notifications/read') {
          const body = JSON.parse((await readBody(req)).toString('utf8') || '{}') as { ids?: unknown; all?: unknown };
          const ids = Array.isArray(body.ids) ? body.ids.filter((id): id is string => typeof id === 'string') : [];
          send(res, 200, await markNotifications(dir, user.id, ids, body.all === true));
          return;
        }
        send(res, 404, { error: 'missing' });
        return;
      }

      if (req.method === 'GET' && url === '/api/feed') {
        const loaded = await mural.load();
        if (storageFailed(loaded)) {
          failFeed(res, true);
          return;
        }
        const feed = loaded.store as FeedStore;
        const visible = feed.posts.filter((post) => canSeePost(post, user));
        const visibleIds = new Set(visible.map((post) => post.id));
        const saved = (feed.saved?.[user.id] ?? []).filter((id) => visibleIds.has(id));
        const photos = await hydrateProfilePhotos(dir);
        send(res, 200, {
          posts: visible.map((post) => publicPost(post, user, saved, photos)),
          reposts: feed.reposts.filter((item) => visibleIds.has(item.originalId)),
          saved,
        });
        return;
      }

      if (req.method === 'POST' && url === '/api/feed') {
        try {
        const body = JSON.parse((await readBody(req)).toString('utf8')) as Partial<FeedPost> & { images?: unknown; blocks?: unknown; journalHref?: string; nonce?: string };
        const blocks = cleanBlocks(body.blocks, body.kind === 'recognition' ? 10000 : 4000);
        const joined = blocks?.length ? blocks.filter((block) => block.type === 'text').map((block) => block.text).join('\n\n') : '';
        const written = String(body.body ?? '').trim();
        const images = blocks?.length ? blocks.filter((block) => block.type === 'image').map((block) => block.url) : cleanImages(body.images ?? (body.image ? [body.image] : []));
        const listed = cleanAttachments(body.attachments);
        const attachment = cleanAttachment(body.attachment) ?? listed[0];
        const attachments = listed.length ? listed : (attachment ? [attachment] : []);
        const chosen = Array.isArray(body.poll)
          ? body.poll.map((item) => ({ id: String(item?.id ?? ''), label: String(item?.label ?? '').trim() })).filter((item) => item.label).slice(0, 12)
          : [];
        const labels = chosen.map((item) => item.label);
        const unique = new Set(labels.map((label) => label.toLowerCase()));
        if (labels.length > 0 && (labels.length < 2 || unique.size !== labels.length)) return send(res, 400, { error: 'poll' });
        const usedIds = new Set<string>();
        const poll = chosen.length ? chosen.map((item, index) => {
          const given = /^opt-[A-Za-z0-9_-]{1,40}$/.test(item.id) && !usedIds.has(item.id) ? item.id : `opt-${index + 1}`;
          usedIds.add(given);
          return { id: given, label: item.label, votes: 0 };
        }) : undefined;
        const text = poll ? (written || joined) : (blocks?.length ? joined : written);
        const journalHref = typeof body.journalHref === 'string' && /^\/announcements\/[A-Za-z0-9._-]{1,80}$/.test(body.journalHref) ? body.journalHref : undefined;
        const bannerTitle = String(body.bannerTitle ?? '').trim().slice(0, 180);
        const announcement = body.kind === 'announcement' || Boolean(journalHref);
        if (!text.trim() && images.length === 0 && attachments.length === 0 && !poll && !announcement) return send(res, 400, { error: 'body' });
        if (body.kind === 'recognition' && !text.trim() && !String(body.caption ?? '').trim()) return send(res, 400, { error: 'caption' });
        const mood = cleanMood(body.mood);
        const audience = cleanAudience(body.audience);
        const moodAudience = mood ? cleanMoodAudience(body.moodAudience) : undefined;
        const shareMood = Boolean(mood) && body.shareMood !== false;
        const recognition = body.kind === 'recognition';
        if (recognition && !canRecognize(user)) return send(res, 403, { error: 'forbidden' });
        const recognizedName = String(body.recognizedName ?? '').trim();
        if (recognition && !recognizedName) return send(res, 400, { error: 'person' });
        const recognizedBy = String(body.recognizedBy ?? '').trim();
        const receivedRecognition = Boolean(body.receivedRecognition);
        const caption = String(body.caption ?? '').trim().slice(0, body.kind === 'recognition' ? 10000 : 2000);
        const comment = String(body.comment ?? '').trim().slice(0, 2000);
        const journalCategory = String(body.journalCategory ?? '').trim().slice(0, 40);
        const journalExcerpt = String(body.journalExcerpt ?? '').trim().slice(0, 2000);
        const nonce = String(body.nonce ?? '').trim().slice(0, 80);
        const createdAt = new Date().toISOString();
        const result = await applyFeed(res, (feed) => {
          if (nonce) {
            const same = feed.posts.find((item) => item.authorId === user.id && item.nonce === nonce);
            if (same) return { skip: true, duplicate: same, store: feed };
          } else {
            const recent = feed.posts.find((item) => item.authorId === user.id && item.body === text && Date.now() - Date.parse(item.createdAt) < 1200);
            if (recent && recent.images?.join() === images.join()) {
              return { skip: true, duplicate: recent, store: feed };
            }
          }
          const post: FeedPost = {
            id: `post-${Date.now()}-${randomBytes(4).toString('hex')}`,
            kind: recognition ? 'recognition' : announcement ? 'announcement' : poll ? 'poll' : images.length ? 'image' : 'text',
            author: user.name,
            authorId: user.id,
            role: user.role,
            department: user.department,
            avatar: user.avatar,
            time: 'agora',
            body: text || caption || comment || bannerTitle,
            image: images[0],
            images,
            blocks: blocks?.length ? blocks : undefined,
            attachment: attachments[0],
            attachments: attachments.length ? attachments : undefined,
            likes: 0,
            likedBy: [],
            reactions: [],
            shares: 0,
            comments: [],
            poll,
            pollMultiple: Boolean(poll && body.pollMultiple),
            pollShowVoters: Boolean(poll && body.pollShowVoters),
            voteNames: {},
            pollClosesAt: poll && typeof body.pollClosesAt === 'string' && Number.isFinite(Date.parse(body.pollClosesAt)) ? body.pollClosesAt : undefined,
            votes: {},
            voteSets: {},
            bannerTitle: announcement
              ? (bannerTitle || 'Jornal')
              : recognition
                ? (bannerTitle || `Reconhecimento especial para ${recognizedName.split(' ')[0]}!`)
                : bannerTitle || undefined,
            journalHref,
            journalCategory: announcement && journalCategory ? journalCategory : undefined,
            journalExcerpt: announcement && journalExcerpt ? journalExcerpt : undefined,
            recognizedName: recognition ? recognizedName : undefined,
            recognizedBy: recognition && recognizedBy ? recognizedBy : undefined,
            receivedRecognition: recognition ? receivedRecognition : undefined,
            caption: caption || undefined,
            comment: comment || undefined,
            tag: recognition ? String(body.tag ?? '').trim() : undefined,
            nonce: nonce || undefined,
            audience,
            mood,
            moodAudience,
            shareMood,
            createdAt,
            updatedAt: createdAt,
          };
          feed.posts.unshift(post);
          return { store: feed, post };
        });
        if (!result) return;
        const savedPost = result.duplicate ?? result.post;
        if (!savedPost) return send(res, 500, { error: 'publish' });
        if (mood && shareMood && !result.duplicate) {
          try {
            applySharedMood(user.id, mood, moodAudience ?? 'team', savedPost.id);
          } catch {
            /* a publicação já foi gravada; o humor fica como estava */
          }
        }
        if (savedPost.kind === 'recognition') {
          try {
            await rememberRecognitionPost(savedPost);
          } catch {
            console.error('[unica] recognition board', 'failed');
          }
        }
        if (!result.duplicate) {
          await safeNotify(() => notifyMentionsInText(dir, {
            text: savedPost.body,
            people: noticePeople(),
            actor: user,
            href: `/publicacao/${savedPost.id}`,
            targetId: savedPost.id,
            preview: savedPost.body,
          }));
        }
        send(res, result.duplicate ? 200 : 201, { post: publicPost(savedPost, user, result.store.saved?.[user.id] ?? []) });
        } catch {
          if (!res.headersSent) send(res, 500, { error: 'publish' });
        }
        return;
      }

      const likeMatch = /^\/api\/feed\/([^/]+)\/like$/.exec(url);
      if (req.method === 'POST' && likeMatch) {
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}') as { kind?: string };
        const kind: Reaction['kind'] | '' = body.kind === 'love' ? 'love' : body.kind === 'like' ? 'like' : '';
        if (!kind) return send(res, 400, { error: 'kind' });
        const result = await applyFeed(res, (feed) => {
          const post = openPost(feed, likeMatch[1], user);
          if (!post) return { skip: true, missing: true, store: feed };
          const before = reactionsOf(post);
          const mine = before.filter((item) => item.userId === user.id);
          const same = mine.some((item) => item.kind === kind);
          const next = same
            ? before.filter((item) => item.userId !== user.id)
            : [...before.filter((item) => item.userId !== user.id), { userId: user.id, name: user.name, kind }];
          post.reactions = next;
          post.likedBy = [...new Set(next.map((item) => item.userId))];
          post.likes = Math.max(0, (typeof post.likes === 'number' ? post.likes : before.length) + next.length - before.length);
          post.updatedAt = new Date().toISOString();
          return { store: feed, post, added: !same };
        });
        if (!result) return;
        if (result.missing || !result.post) return send(res, 404, { error: 'missing' });
        const likedPost = result.post;
        if (result.added) {
          await safeNotify(() => queueReaction(dir, {
            userId: likedPost.authorId,
            actorId: user.id,
            actorName: user.name,
            actorAvatar: user.avatar,
            targetId: likedPost.id,
            href: `/publicacao/${likedPost.id}`,
            action: 'reagiu à sua publicação',
          }));
        }
        send(res, 200, { post: publicPost(likedPost, user, result.store.saved?.[user.id] ?? []) });
        return;
      }

      const voteMatch = /^\/api\/feed\/([^/]+)\/vote$/.exec(url);
      if (req.method === 'POST' && voteMatch) {
        const body = JSON.parse((await readBody(req)).toString('utf8')) as { optionId?: string };
        const requestedId = String(body.optionId ?? '');
        const result = await applyFeed(res, (feed) => {
          const post = openPost(feed, voteMatch[1], user);
          if (!post?.poll) return { skip: true, missing: true, store: feed };
          if (post.pollClosesAt && Date.parse(post.pollClosesAt) <= Date.now()) return { skip: true, closed: true, store: feed };
          let optionId = requestedId;
          if (!post.poll.some((item) => item.id === optionId)) {
            const zero = /^opt-(\d+)$/.exec(requestedId);
            const index = zero ? Number(zero[1]) : -1;
            optionId = post.poll.find((item) => item.id === `opt-${index + 1}`)?.id ?? post.poll[index]?.id ?? '';
          }
          if (!optionId) return { skip: true, badOption: true, store: feed };
          if (post.pollMultiple) {
            post.voteSets = post.voteSets ?? {};
            const picked = new Set(post.voteSets[user.id] ?? []);
            const option = post.poll.find((item) => item.id === optionId);
            if (!option) return { skip: true, badOption: true, store: feed };
            if (picked.has(optionId)) {
              picked.delete(optionId);
              option.votes = Math.max(0, option.votes - 1);
            } else {
              picked.add(optionId);
              option.votes += 1;
            }
            post.voteSets[user.id] = [...picked];
            rememberVoter(post, user, post.voteSets[user.id].length > 0);
            post.updatedAt = new Date().toISOString();
            return { store: feed, post };
          }
          post.votes = post.votes ?? {};
          const previous = post.votes[user.id];
          if (previous === optionId) {
            delete post.votes[user.id];
            rememberVoter(post, user, false);
            const current = post.poll.find((item) => item.id === optionId);
            if (current) current.votes = Math.max(0, current.votes - 1);
          } else {
            if (previous) {
              const old = post.poll.find((item) => item.id === previous);
              if (old) old.votes = Math.max(0, old.votes - 1);
            }
            post.votes[user.id] = optionId;
            rememberVoter(post, user, true);
            const next = post.poll.find((item) => item.id === optionId);
            if (next) next.votes += 1;
          }
          post.updatedAt = new Date().toISOString();
          return { store: feed, post };
        });
        if (!result) return;
        if (result.missing || !result.post) return send(res, 404, { error: 'missing' });
        if (result.badOption) return send(res, 400, { error: 'option' });
        if (result.closed) return send(res, 409, { error: 'closed' });
        send(res, 200, { post: publicPost(result.post, user, result.store.saved?.[user.id] ?? [], await hydrateProfilePhotos(dir)) });
        return;
      }

      const saveMatch = /^\/api\/feed\/([^/]+)\/save$/.exec(url);
      if (req.method === 'POST' && saveMatch) {
        const result = await applyFeed(res, (feed) => {
          const post = openPost(feed, saveMatch[1], user);
          if (!post) return { skip: true, missing: true, store: feed };
          feed.saved = feed.saved ?? {};
          const list = new Set(feed.saved[user.id] ?? []);
          if (list.has(post.id)) list.delete(post.id);
          else list.add(post.id);
          feed.saved[user.id] = [...list];
          return { store: feed, post, saved: feed.saved[user.id] };
        });
        if (!result) return;
        if (result.missing || !result.post) return send(res, 404, { error: 'missing' });
        send(res, 200, { post: publicPost(result.post, user, result.saved ?? []), saved: result.saved ?? [] });
        return;
      }

      const shareMatch = /^\/api\/feed\/([^/]+)\/share$/.exec(url);
      if (req.method === 'POST' && shareMatch) {
        const result = await applyFeed(res, (feed) => {
          const post = openPost(feed, shareMatch[1], user);
          if (!post) return { skip: true, missing: true, store: feed };
          post.shares += 1;
          post.updatedAt = new Date().toISOString();
          return { store: feed, post };
        });
        if (!result) return;
        if (result.missing || !result.post) return send(res, 404, { error: 'missing' });
        send(res, 200, { post: publicPost(result.post, user, result.store.saved?.[user.id] ?? []) });
        return;
      }

      const commentMatch = /^\/api\/feed\/([^/]+)\/comments$/.exec(url);
      if (req.method === 'POST' && commentMatch) {
        const body = JSON.parse((await readBody(req)).toString('utf8')) as { body?: string; media?: unknown; replyTo?: unknown; blocks?: unknown };
        const blocks = cleanCommentBlocks(body.blocks);
        const text = (blocks.length ? blocks.flatMap((block) => (block.type === 'text' ? [block.text.trim()] : [])).join('\n') : String(body.body ?? '')).trim();
        const media = blocks.length
          ? blocks.flatMap((block) => (block.type === 'text' ? [] : [{ kind: block.type, url: block.url, ...(block.name ? { name: block.name } : {}) }]))
          : cleanMediaList(body.media);
        if (!text && media.length === 0) return send(res, 400, { error: 'body' });
        if (text.length > 2000) return send(res, 400, { error: 'body' });
        const result = await applyFeed(res, (feed) => {
          const post = openPost(feed, commentMatch[1], user);
          if (!post) return { skip: true, missing: true, store: feed };
          let replyTo = typeof body.replyTo === 'string' ? body.replyTo : '';
          if (replyTo) {
            const target = post.comments.find((item) => item.id === replyTo);
            if (!target) replyTo = '';
            else if (target.replyTo) replyTo = target.replyTo;
          }
          const comment = {
            id: `c-${Date.now()}`,
            author: user.name,
            authorId: user.id,
            avatar: user.avatar,
            body: text,
            time: 'agora',
            likes: 0,
            likedBy: [],
            media,
            ...(blocks.length ? { blocks } : {}),
            replyTo: replyTo || undefined,
            createdAt: new Date().toISOString(),
          };
          post.comments.push(comment);
          post.updatedAt = new Date().toISOString();
          return { store: feed, post, comment };
        });
        if (!result) return;
        if (result.missing || !result.post) return send(res, 404, { error: 'missing' });
        const commentedPost = result.post;
        const savedComment = result.comment ?? commentedPost.comments[commentedPost.comments.length - 1];
        const shown = commentPreview(savedComment?.body, savedComment?.media);
        await safeNotify(async () => {
          const people = noticePeople();
          if (savedComment?.replyTo) {
            const parent = commentedPost.comments.find((item) => item.id === savedComment.replyTo);
            if (parent?.authorId) {
              await notifyMention(dir, {
                userId: parent.authorId,
                actorId: user.id,
                actorName: user.name,
                actorAvatar: user.avatar,
                action: 'respondeu seu comentário',
                preview: shown.preview,
                media: shown.media,
                href: `/publicacao/${commentedPost.id}`,
                targetId: commentedPost.id,
              });
            }
          } else {
            await notifyComment(dir, {
              userId: commentedPost.authorId,
              actorId: user.id,
              actorName: user.name,
              actorAvatar: user.avatar,
              action: 'comentou na sua publicação',
              preview: shown.preview,
              media: shown.media,
              href: `/publicacao/${commentedPost.id}`,
              targetId: commentedPost.id,
            });
          }
          await notifyMentionsInText(dir, {
            text: savedComment?.body,
            people,
            actor: user,
            href: `/publicacao/${commentedPost.id}`,
            targetId: commentedPost.id,
            preview: savedComment?.body,
            media: savedComment?.media,
          });
        });
        send(res, 201, { post: publicPost(commentedPost, user, result.store.saved?.[user.id] ?? []) });
        return;
      }

      const commentLike = /^\/api\/feed\/([^/]+)\/comments\/([^/]+)\/like$/.exec(url);
      if (req.method === 'POST' && commentLike) {
        const result = await applyFeed(res, (feed) => {
          const post = openPost(feed, commentLike[1], user);
          const comment = post?.comments.find((item) => item.id === commentLike[2]);
          if (!post || !comment) return { skip: true, missing: true, store: feed };
          comment.likedBy = comment.likedBy ?? [];
          const already = comment.likedBy.includes(user.id);
          comment.likedBy = already ? comment.likedBy.filter((id) => id !== user.id) : [...comment.likedBy, user.id];
          comment.likes = comment.likedBy.length;
          post.updatedAt = new Date().toISOString();
          return { store: feed, post, added: !already, comment };
        });
        if (!result) return;
        if (result.missing || !result.post) return send(res, 404, { error: 'missing' });
        const likedCommentPost = result.post;
        const likedComment = result.comment;
        if (result.added && likedComment?.authorId) {
          await safeNotify(() => queueReaction(dir, {
            userId: likedComment.authorId,
            actorId: user.id,
            actorName: user.name,
            actorAvatar: user.avatar,
            targetId: likedComment.id,
            href: `/publicacao/${likedCommentPost.id}`,
            action: 'reagiu ao seu comentário',
          }));
        }
        send(res, 200, { post: publicPost(likedCommentPost, user, result.store.saved?.[user.id] ?? []) });
        return;
      }

      const deleteComment = /^\/api\/feed\/([^/]+)\/comments\/([^/]+)$/.exec(url);
      if (req.method === 'DELETE' && deleteComment) {
        const result = await applyFeed(res, (feed) => {
          const post = openPost(feed, deleteComment[1], user);
          if (!post) return { skip: true, missing: true, store: feed };
          const comment = post.comments.find((item) => item.id === deleteComment[2]);
          if (!comment) return { skip: true, missing: true, store: feed };
          const allowed = wroteIt(comment.authorId, comment.author, user.id, user.name) || wroteIt(post.authorId, post.author, user.id, user.name) || isLeader(user);
          if (!allowed) return { skip: true, forbidden: true, store: feed };
          post.comments = post.comments.filter((item) => item.id !== comment.id && item.replyTo !== comment.id);
          post.updatedAt = new Date().toISOString();
          return { store: feed, post };
        });
        if (!result) return;
        if (result.forbidden) return send(res, 403, { error: 'forbidden' });
        if (result.missing || !result.post) return send(res, 404, { error: 'missing' });
        send(res, 200, { post: publicPost(result.post, user, result.store.saved?.[user.id] ?? []) });
        return;
      }

      const editPost = /^\/api\/feed\/([^/]+)$/.exec(url);
      if (req.method === 'PATCH' && editPost) {
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}') as Partial<FeedPost> & { images?: unknown; blocks?: unknown };
        const result = await applyFeed(res, (feed) => {
          const post = openPost(feed, editPost[1], user);
          if (!post) return { skip: true, missing: true, store: feed };
          if (post.kind === 'recognition' ? !isLeader(user) : (!wroteIt(post.authorId, post.author, user.id, user.name) && !isLeader(user))) return { skip: true, forbidden: true, store: feed };
          const incoming = body.blocks !== undefined ? cleanBlocks(body.blocks, post.kind === 'recognition' ? 10000 : 4000) : undefined;
          const written = body.body !== undefined ? String(body.body).trim().slice(0, post.kind === 'recognition' ? 10000 : 4000) : undefined;
          let blocks = incoming ?? post.blocks;
          const keepsLayout = Boolean(post.poll) || post.kind === 'announcement' || post.kind === 'recognition';
          if (incoming === undefined && written !== undefined && !keepsLayout && post.blocks?.length) {
            const next: NonNullable<FeedPost['blocks']> = [];
            let placed = false;
            for (const block of post.blocks) {
              if (block.type !== 'text') {
                next.push(block);
                continue;
              }
              if (!placed && written) {
                next.push({ type: 'text', text: written });
                placed = true;
              }
            }
            if (written && !placed) next.unshift({ type: 'text', text: written });
            blocks = next;
          }
          const pollValue = (body as { poll?: unknown }).poll;
          const labels = Array.isArray(pollValue)
            ? pollValue.map((item) => String((item as { label?: string })?.label ?? '').trim()).filter(Boolean).slice(0, 12)
            : null;
          if (labels && (labels.length < 2 || new Set(labels.map((label) => label.toLowerCase())).size !== labels.length)) {
            return { skip: true, badBody: true, store: feed };
          }
          if (pollValue === null || (incoming && !incoming.some((block) => block.type === 'poll') && !(labels && labels.length >= 2))) clearPostPoll(post);
          else if (labels && labels.length >= 2) {
            const closesValue = (body as { pollClosesAt?: unknown }).pollClosesAt;
            const closes = closesValue === null || closesValue === ''
              ? undefined
              : typeof closesValue === 'string' && Number.isFinite(Date.parse(closesValue))
                ? closesValue
                : post.pollClosesAt;
            applyPollUpdate(post, labels, Boolean(body.pollMultiple), Boolean(body.pollShowVoters), closes);
          }
          const hasPoll = Boolean(post.poll?.length);
          const joined = blocks?.length ? blocks.filter((block) => block.type === 'text').map((block) => block.text).join('\n\n') : '';
          const question = hasPoll ? (written ?? post.body).trim() : '';
          if (hasPoll && !question) return { skip: true, badBody: true, store: feed };
          const text = hasPoll ? question : blocks?.length ? joined : written !== undefined ? written : post.body;
          const images = incoming !== undefined
            ? (blocks ?? []).filter((block) => block.type === 'image').map((block) => block.url)
            : body.images !== undefined || body.image !== undefined
              ? cleanImages(body.images ?? (body.image ? [body.image] : []))
              : (post.images ?? []);
          const files = incoming !== undefined
            ? fileBlocks(blocks)
            : (post.attachments?.length ? post.attachments : post.attachment ? [post.attachment] : []);
          const bannerTitle = body.bannerTitle !== undefined ? String(body.bannerTitle ?? '').trim().slice(0, 180) : post.bannerTitle;
          if (!String(text).trim() && images.length === 0 && files.length === 0 && !hasPoll && post.kind !== 'announcement') {
            return { skip: true, badBody: true, store: feed };
          }
          post.body = text;
          if (typeof body.caption === 'string') post.caption = body.caption.trim().slice(0, post.kind === 'recognition' ? 10000 : 2000) || undefined;
          post.images = images;
          post.image = images[0];
          post.blocks = blocks?.length ? blocks : undefined;
          if (incoming !== undefined) {
            post.attachments = files.length ? files : undefined;
            post.attachment = files[0];
          }
          if (post.kind === 'text' || post.kind === 'image' || post.kind === 'poll') {
            post.kind = hasPoll ? 'poll' : images.length ? 'image' : 'text';
          }
          if (body.audience === 'team' || body.audience === 'management') post.audience = cleanAudience(body.audience);
          if ((body as { mood?: unknown }).mood === null) {
            post.mood = undefined;
            post.moodAudience = undefined;
            post.shareMood = undefined;
          } else if (typeof body.mood === 'string') {
            const mood = cleanMood(body.mood);
            post.mood = mood;
            if (mood) {
              post.moodAudience = cleanMoodAudience(body.moodAudience);
              post.shareMood = body.shareMood !== false;
            }
          }
          post.bannerTitle = bannerTitle || undefined;
          post.updatedAt = new Date().toISOString();
          return { store: feed, post };
        });
        if (!result) return;
        if (result.forbidden) return send(res, 403, { error: 'forbidden' });
        if (result.badBody) return send(res, 400, { error: 'body' });
        if (result.missing || !result.post) return send(res, 404, { error: 'missing' });
        send(res, 200, { post: publicPost(result.post, user, result.store.saved?.[user.id] ?? []) });
        return;
      }

      const deletePost = /^\/api\/feed\/([^/]+)$/.exec(url);
      if (req.method === 'DELETE' && deletePost) {
        const result = await applyFeed(res, (feed) => {
          const index = feed.posts.findIndex((item) => item.id === deletePost[1]);
          if (index < 0) return { skip: true, missing: true, store: feed };
          const post = feed.posts[index];
          if (!canSeePost(post, user)) return { skip: true, missing: true, store: feed };
          const allowed = post.kind === 'recognition' ? isLeader(user) : wroteIt(post.authorId, post.author, user.id, user.name) || isLeader(user);
          if (!allowed) return { skip: true, forbidden: true, store: feed };
          const removedReposts = feed.reposts.filter((item) => item.originalId === post.id).map((item) => item.id);
          feed.deletedIds = [...new Set([...(feed.deletedIds ?? []), post.id])];
          feed.deletedRepostIds = [...new Set([...(feed.deletedRepostIds ?? []), ...removedReposts])];
          feed.posts.splice(index, 1);
          feed.reposts = feed.reposts.filter((item) => item.originalId !== post.id);
          return { store: feed, post };
        });
        if (!result) return;
        if (result.forbidden) return send(res, 403, { error: 'forbidden' });
        if (result.missing) return send(res, 404, { error: 'missing' });
        await safeNotify(() => dropNotifications(dir, (item: { targetId?: string; href?: string }) => item.targetId === deletePost[1] || String(item.href ?? '').includes(`/publicacao/${deletePost[1]}`)));
        send(res, 200, { ok: true });
        return;
      }

      const repostMatch = /^\/api\/feed\/([^/]+)\/repost$/.exec(url);
      if (req.method === 'POST' && repostMatch) {
        const body = JSON.parse((await readBody(req)).toString('utf8')) as { note?: string };
        const result = await applyFeed(res, (feed) => {
          const original = openPost(feed, repostMatch[1], user);
          if (!original) return { skip: true, missing: true, store: feed };
          if (feed.reposts.some((item) => item.userId === user.id && item.originalId === original.id)) {
            return { skip: true, already: true, store: feed };
          }
          const repost: Repost = {
            id: `repost-${Date.now()}`,
            userId: user.id,
            userName: user.name,
            avatar: user.avatar,
            originalId: original.id,
            note: String(body.note ?? '').trim(),
            createdAt: new Date().toISOString(),
          };
          feed.reposts.unshift(repost);
          return { store: feed, repost };
        });
        if (!result) return;
        if (result.already) return send(res, 409, { error: 'duplicate' });
        if (result.missing || !result.repost) return send(res, 404, { error: 'missing' });
        send(res, 201, { repost: result.repost });
        return;
      }

      const undo = /^\/api\/reposts\/([^/]+)$/.exec(url);
      if (req.method === 'DELETE' && undo) {
        const result = await applyFeed(res, (feed) => {
          const repost = feed.reposts.find((item) => item.id === undo[1]);
          if (!repost) return { skip: true, missing: true, store: feed };
          if (repost.userId !== user.id && !isLeader(user)) return { skip: true, forbidden: true, store: feed };
          feed.deletedRepostIds = [...new Set([...(feed.deletedRepostIds ?? []), repost.id])];
          feed.reposts = feed.reposts.filter((item) => item.id !== repost.id);
          return { store: feed };
        });
        if (!result) return;
        if (result.forbidden) return send(res, 403, { error: 'forbidden' });
        if (result.missing) return send(res, 404, { error: 'missing' });
        send(res, 200, { ok: true });
        return;
      }

      if (req.method === 'GET' && url === '/api/document-favorites') {
        const current = await loadJournalDurable();
        const stored = current.documentSaved[user.id];
        if (stored) return send(res, 200, { ids: stored });
        const legacy = loadAuth().favorites[user.id] ?? [];
        if (legacy.length) {
          current.documentSaved[user.id] = legacy;
          await keepJournal(current);
        }
        send(res, 200, { ids: legacy });
        return;
      }

      if (req.method === 'PUT' && url === '/api/document-favorites') {
        const body = JSON.parse((await readBody(req)).toString('utf8')) as { ids?: string[] };
        const ids = Array.isArray(body.ids) ? body.ids.filter((id) => typeof id === 'string' && id.length > 0 && id.length <= 80).slice(0, 200) : [];
        const current = await loadJournalDurable();
        current.documentSaved[user.id] = ids;
        await keepJournal(current);
        send(res, 200, { ids });
        return;
      }

      if (profilePhotoRoute) {
        if (req.method === 'GET' && url === '/api/profile-photos') {
          send(res, 200, { photos: await hydrateProfilePhotos(dir) });
          return;
        }
        if (req.method === 'PUT' && url === '/api/profile-photo') {
          const body = JSON.parse((await readBody(req)).toString('utf8')) as { url?: string };
          const next = String(body.url ?? '').trim();
          const photos = await saveProfilePhoto(dir, user.id, next);
          if (!photos) return send(res, 400, { error: 'photo' });
          send(res, 200, { url: photos[user.id] ?? '' });
          return;
        }
        if (req.method === 'DELETE' && url === '/api/profile-photo') {
          await saveProfilePhoto(dir, user.id, '');
          send(res, 200, { url: '' });
          return;
        }
        return send(res, 404, { error: 'missing' });
      }

      if (req.method === 'GET' && url === '/api/colleagues') {
        const auth = loadAuth();
        const photos = await hydrateProfilePhotos(dir);
        const colleagues = (auth.colleagues ?? []).map((item) => ({ ...item, avatar: liveAvatar(photos, item.id, item.avatar) }));
        const patches = { ...(auth.rosterPatches ?? {}) };
        for (const [id, photo] of Object.entries(photos)) {
          patches[id] = { ...(patches[id] ?? {}), avatar: String(photo) };
        }
        send(res, 200, { colleagues, patches, hidden: auth.rosterHidden ?? [] });
        return;
      }

      function liveRoster(auth: AuthStore) {
        return mergeTeamRoster({ colleagues: auth.colleagues, patches: auth.rosterPatches, hidden: auth.rosterHidden }, teamRoster);
      }

      function mailUsed(auth: AuthStore, email: string, exceptId?: string) {
        const colleagues = Array.isArray(auth.colleagues) ? auth.colleagues : [];
        const own = exceptId
          ? String(colleagues.find((item) => item.id === exceptId)?.email ?? auth.rosterPatches?.[exceptId]?.email ?? teamRoster.find((item) => item.id === exceptId)?.email ?? '').toLowerCase()
          : '';
        if (email !== own && accounts.some((item) => item.email.toLowerCase() === email)) return true;
        return liveRoster(auth).some((item) => item.id !== exceptId && item.email.toLowerCase() === email);
      }

      function ramalUsed(auth: AuthStore, ramal: string, exceptId?: string) {
        if (!ramal) return false;
        return liveRoster(auth).some((item) => item.id !== exceptId && item.ramal === ramal);
      }

      function renameBirthday(id: string, previous: string, name: string) {
        if (!previous || foldTeam(previous) === foldTeam(name)) return;
        let changed = false;
        const events = loadEvents().map((item) => {
          if (item.type !== 'aniversario') return item;
          const same = item.personId === id || (!item.personId && foldTeam(item.personName) === foldTeam(previous));
          if (!same) return item;
          changed = true;
          return { ...item, personName: name, title: item.title === `Aniversário de ${previous}` ? `Aniversário de ${name}` : item.title };
        });
        if (changed) saveEvents(events);
      }

      if (req.method === 'POST' && url === '/api/colleagues') {
        if (!isLeader(user)) return send(res, 403, { error: 'forbidden' });
        const body = JSON.parse((await readBody(req)).toString('utf8')) as Partial<Colleague>;
        const name = String(body.name ?? '').trim();
        const email = String(body.email ?? '').trim().toLowerCase();
        const funcao = String(body.funcao ?? '');
        const ramal = String(body.ramal ?? '').trim();
        if (!name || !email || !FUNCOES.includes(funcao)) return send(res, 400, { error: 'fields' });
        if (ramal && !/^\d{3,4}$/.test(ramal)) return send(res, 400, { error: 'ramal' });
        const auth = loadAuth();
        if (!Array.isArray(auth.colleagues)) auth.colleagues = [];
        if (mailUsed(auth, email)) return send(res, 409, { error: 'email' });
        if (ramalUsed(auth, ramal)) return send(res, 409, { error: 'ramal' });
        const colleague: Colleague = {
          id: `col-${Date.now()}`,
          name,
          email,
          role: funcao,
          department: 'Atendimento',
          avatar: '',
          phone: String(body.phone ?? '').trim(),
          ramal,
          funcao,
        };
        auth.colleagues.unshift(colleague);
        saveAuth(auth);
        try {
          const created = await ensureColleagueLogin(colleague, true);
          if (!created) {
            auth.colleagues = auth.colleagues.filter((item) => item.id !== colleague.id);
            saveAuth(auth);
            return send(res, 409, { error: 'email' });
          }
        } catch {
          auth.colleagues = auth.colleagues.filter((item) => item.id !== colleague.id);
          saveAuth(auth);
          return send(res, 503, { error: 'unavailable' });
        }
        send(res, 201, { colleague });
        return;
      }

      const colleagueMatch = /^\/api\/colleagues\/([^/]+)$/.exec(url);
      if (colleagueMatch && (req.method === 'PUT' || req.method === 'DELETE')) {
        if (!isLeader(user)) return send(res, 403, { error: 'forbidden' });
        const id = decodeURIComponent(colleagueMatch[1]);
        const auth = loadAuth();
        if (!Array.isArray(auth.colleagues)) auth.colleagues = [];
        const seeded = teamRoster.find((item) => item.id === id);
        const stored = auth.colleagues.find((item) => item.id === id);
        if (!seeded && !stored) return send(res, 404, { error: 'missing' });
        if (req.method === 'DELETE') {
          const name = stored?.name || seeded?.name || '';
          auth.colleagues = auth.colleagues.filter((item) => item.id !== id);
          auth.rosterHidden = [...new Set([...(auth.rosterHidden ?? []), id])];
          if (auth.rosterPatches) delete auth.rosterPatches[id];
          saveAuth(auth);
          dropBirthday(id, name);
          if (!seeded) {
            try {
              await removeColleagueLogin(id);
            } catch {
              return send(res, 503, { error: 'unavailable' });
            }
          }
          send(res, 200, { ok: true });
          return;
        }
        const current = stored ?? { ...seeded!, ...(auth.rosterPatches?.[id] ?? {}) };
        const previousName = String(current.name ?? '');
        const body = JSON.parse((await readBody(req)).toString('utf8')) as Partial<Colleague>;
        const name = String(body.name ?? '').trim();
        const email = String(body.email ?? '').trim().toLowerCase();
        const funcao = String(body.funcao ?? '');
        const ramal = String(body.ramal ?? '').trim();
        if (!name || !email || !FUNCOES.includes(funcao)) return send(res, 400, { error: 'fields' });
        if (ramal && !/^\d{3,4}$/.test(ramal)) return send(res, 400, { error: 'ramal' });
        if (mailUsed(auth, email, id)) return send(res, 409, { error: 'email' });
        if (ramalUsed(auth, ramal, id)) return send(res, 409, { error: 'ramal' });
        const next: Colleague = {
          ...current,
          id,
          name,
          email,
          role: funcao,
          funcao,
          ramal,
          phone: body.phone == null ? String(current.phone ?? '') : String(body.phone).trim(),
          avatar: current.avatar || '',
          department: current.department || 'Atendimento',
        };
        if (stored) auth.colleagues = auth.colleagues.map((item) => item.id === id ? next : item);
        else auth.rosterPatches = { ...(auth.rosterPatches ?? {}), [id]: next };
        saveAuth(auth);
        renameBirthday(id, previousName, name);
        await renameLibraryAuthor(id, previousName, name);
        if (stored) {
          try {
            await syncColleagueLogin(next, String(current.email ?? ''));
          } catch {
            return send(res, 503, { error: 'unavailable' });
          }
        }
        send(res, 200, { colleague: next });
        return;
      }

      if (req.method === 'POST' && url === '/api/password-resets') {
        if (!isLeader(user)) return send(res, 403, { error: 'forbidden' });
        const body = JSON.parse((await readBody(req)).toString('utf8')) as { email?: string; method?: string; forceChange?: boolean };
        const email = String(body.email ?? '').trim().toLowerCase();
        const method = body.method === 'temp' ? 'temp' : 'link';
        const authNow = loadAuth();
        const known = accounts.some((item) => item.email.toLowerCase() === email)
          || liveRoster(authNow).some((item) => item.email.toLowerCase() === email);
        if (!email.includes('@') || !known) return send(res, 404, { error: 'missing' });
        if (method === 'link') {
          send(res, 200, { ok: true, method: 'link' });
          return;
        }
        const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
        const password = [...randomBytes(10)].map((value) => alphabet[value % alphabet.length]).join('');
        const auth = loadAuth();
        const salt = randomBytes(16).toString('hex');
        auth.passwords = { ...(auth.passwords ?? {}), [email]: { salt, hash: hashPassword(password, salt), mustChange: body.forceChange !== false } };
        saveAuth(auth);
        if (!supabaseConfigError()) {
          try {
            const store = supabaseAuthStore();
            const found = await store.findCredential(email);
            if (found) {
              const saved = await store.setPasswordForUser(found.user.id, password);
              if (!saved) return send(res, 503, { error: 'unavailable' });
            } else {
              const person = liveRoster(auth).find((item) => item.email.toLowerCase() === email);
              if (!person) return send(res, 404, { error: 'missing' });
              const created = await store.createUser({
                id: person.id,
                email,
                name: person.name,
                role: person.role || person.funcao,
                department: 'Atendimento',
                avatar: person.avatar || '',
              }, password);
              if (!created.created) {
                const again = await store.findCredential(email);
                if (!again || !(await store.setPasswordForUser(again.user.id, password))) return send(res, 503, { error: 'unavailable' });
              }
            }
          } catch {
            return send(res, 503, { error: 'unavailable' });
          }
        }
        send(res, 200, { ok: true, method: 'temp', password });
        return;
      }

      if (req.method === 'GET' && url === '/api/recognition/likes') {
        send(res, 200, { likes: await loadRecognitionLikes() });
        return;
      }

      if (req.method === 'POST' && url === '/api/recognition/likes') {
        const user = await muralUser(req);
        if (!user) return send(res, 401, { error: 'auth' });
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}') as { id?: string; on?: boolean; seed?: unknown };
        const likes = await loadRecognitionLikes();
        if (Array.isArray(body.seed)) {
          for (const raw of body.seed.slice(0, 80)) {
            const id = clip(raw, 80).trim();
            if (!id) continue;
            likes[id] = [...new Set([...(likes[id] ?? []), user.id])].slice(0, 500);
          }
          await saveRecognitionLikes(likes);
          send(res, 200, { likes });
          return;
        }
        const id = clip(body.id, 80).trim();
        if (!id) return send(res, 400, { error: 'id' });
        const people = new Set(likes[id] ?? []);
        const on = typeof body.on === 'boolean' ? body.on : !people.has(user.id);
        const added = on && !people.has(user.id);
        if (on) people.add(user.id);
        else people.delete(user.id);
        if (people.size) likes[id] = [...people];
        else delete likes[id];
        await saveRecognitionLikes(likes);
        if (added) {
          await safeNotify(async () => {
            const board = await loadRecognitionBoard();
            const item = board.items.find((entry) => entry.id === id);
            const target = item ? findPersonByName(noticePeople(), item.to) : null;
            if (!target) return;
            await queueReaction(dir, {
              userId: target.id,
              actorId: user.id,
              actorName: user.name,
              actorAvatar: user.avatar,
              targetId: id,
              href: '/kudos',
              action: 'reagiu ao seu reconhecimento',
            });
          });
        }
        send(res, 200, { likes });
        return;
      }

      function libraryPeople() {
        const people = new Map<string, { id: string; name: string }>();
        for (const person of [...directoryAccounts(), ...liveRoster(loadAuth())]) {
          const id = String(person.id ?? '').trim();
          const name = String(person.name ?? '').trim();
          if (id && name) people.set(id, { id, name });
        }
        return people;
      }

      function placeholderAuthor(name: string) {
        const folded = foldPerson(name);
        return folded === 'matheus larrie' || folded === 'matheus larrye';
      }

      function rewriteAuthorName(text: string, previous: string, name: string) {
        if (!text || !previous || foldPerson(previous) === foldPerson(name)) return text;
        const escaped = previous.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return text.replace(new RegExp(escaped, 'gi'), name);
      }

      function displayLibraryAuthor(authorId: string, stored: string) {
        const live = authorId ? String(libraryPeople().get(authorId)?.name ?? '').trim() : '';
        if (live) return placeholderAuthor(live) ? 'Matheus Lopes' : live;
        if (placeholderAuthor(stored)) return 'Matheus Lopes';
        return stored || 'Equipe';
      }

      async function uploadOwnerId(fileUrl: string) {
        const match = /^\/api\/uploads\/(up-[a-f0-9]{16})$/.exec(fileUrl);
        if (!match) return '';
        try {
          const meta = JSON.parse(fs.readFileSync(path.join(dir, 'uploads', `${match[1]}.json`), 'utf8')) as { ownerId?: unknown };
          const local = String(meta.ownerId ?? '').trim();
          if (local) return local;
        } catch {
          /* o dono ainda pode estar no arquivo remoto ou na sessão */
        }
        try {
          const remote = String(await readUploadOwner(match[1]) ?? '').trim();
          if (remote) return remote;
        } catch {
          /* a sessão do envio ainda pode ter o dono */
        }
        try {
          const session = await loadUploadSession(match[1]);
          return String(session?.ownerId ?? '').trim();
        } catch {
          return '';
        }
      }

      async function healLibraryDocument(item: LibraryDocument) {
        const people = libraryPeople();
        let authorId = String(item.authorId ?? '').trim();
        if (!authorId) authorId = await uploadOwnerId(item.fileUrl);
        if (!authorId && !placeholderAuthor(item.author)) {
          const named = [...people.values()].find((person) => samePerson(person.name, item.author));
          if (named) authorId = named.id;
        }
        if (!authorId && placeholderAuthor(item.author)) {
          const lopes = [...people.values()].find((person) => foldPerson(person.name) === 'matheus lopes');
          authorId = lopes?.id || '1';
        }
        const previous = item.author;
        const author = displayLibraryAuthor(authorId, item.author);
        const renamed = previous && author && !samePerson(previous, author);
        return {
          ...item,
          author,
          ...(authorId ? { authorId } : {}),
          ...(renamed ? {
            title: rewriteAuthorName(item.title, previous, author),
            subtitle: rewriteAuthorName(item.subtitle, previous, author),
            description: rewriteAuthorName(item.description, previous, author),
          } : {}),
        };
      }

      function ownsLibraryDocument(item: LibraryDocument, account: Account) {
        if (item.authorId && item.authorId === account.id) return true;
        return samePerson(item.author, account.name);
      }

      async function healLibraryStore() {
        const current = await loadLibraryStore();
        const documents: LibraryDocument[] = [];
        let changed = false;
        for (const item of current.documents) {
          const next = await healLibraryDocument(item);
          documents.push(next);
          if (next.author !== item.author || next.authorId !== item.authorId || next.title !== item.title || next.subtitle !== item.subtitle || next.description !== item.description) changed = true;
        }
        if (changed) await saveLibrary(documents, current.deletedIds);
        return { ...current, documents };
      }

      async function renameLibraryAuthor(id: string, previous: string, name: string) {
        if (!id || !previous || foldPerson(previous) === foldPerson(name)) return;
        const current = await healLibraryStore();
        let changed = false;
        const documents = current.documents.map((item) => {
          const owned = item.authorId === id || (!item.authorId && samePerson(item.author, previous));
          if (!owned) return item;
          changed = true;
          return {
            ...item,
            authorId: id,
            author: name,
            title: rewriteAuthorName(item.title, previous, name),
            subtitle: rewriteAuthorName(item.subtitle, previous, name),
            description: rewriteAuthorName(item.description, previous, name),
          };
        });
        if (changed) await saveLibrary(documents, current.deletedIds);
      }

      if (req.method === 'GET' && url === '/api/library') {
        send(res, 200, await healLibraryStore());
        return;
      }

      if (req.method === 'PUT' && url === '/api/library') {
        if (!user) return send(res, 401, { error: 'auth' });
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}') as { document?: unknown; deletedIds?: unknown };
        const current = await healLibraryStore();
        const deletedIds = [...new Set([...current.deletedIds, ...readDeletedIds(body.deletedIds)])];
        const blocked = new Set(deletedIds);
        if (body.document) {
          const item = cleanLibraryDocument(body.document);
          if (!item) return send(res, 400, { error: 'document' });
          if (blocked.has(item.id)) return send(res, 409, { error: 'deleted' });
          const documents = current.documents.filter((entry) => !blocked.has(entry.id));
          const index = documents.findIndex((entry) => entry.id === item.id);
          const previous = index >= 0 ? documents[index] : null;
          if (previous && !isLeader(user) && !ownsLibraryDocument(previous, user)) return send(res, 403, { error: 'forbidden' });
          const authorId = previous ? String(previous.authorId ?? '').trim() : user.id;
          const author = previous
            ? displayLibraryAuthor(authorId, previous.author)
            : displayLibraryAuthor(user.id, user.name);
          const next = isLeader(user)
            ? { ...item, authorId, author }
            : { ...item, featured: previous?.featured === true, pinnedAt: previous?.pinnedAt, authorId, author };
          if (index >= 0) documents[index] = next;
          else documents.unshift(next);
          await saveLibrary(documents.slice(0, 200), deletedIds);
          send(res, 200, { document: next, deletedIds, initialized: true });
          return;
        }
        await saveLibrary(current.documents.filter((entry) => !blocked.has(entry.id)), deletedIds);
        send(res, 200, { documents: current.documents.filter((entry) => !blocked.has(entry.id)), deletedIds, initialized: true });
        return;
      }

      const libraryItem = /^\/api\/library\/([^/]+)$/.exec(url);
      if (libraryItem && req.method === 'DELETE') {
        if (!user) return send(res, 401, { error: 'auth' });
        const id = decodeURIComponent(libraryItem[1]);
        const current = await healLibraryStore();
        const target = current.documents.find((entry) => entry.id === id);
        if (target && !isLeader(user) && !ownsLibraryDocument(target, user)) return send(res, 403, { error: 'forbidden' });
        const deletedIds = [...new Set([...current.deletedIds, id])];
        await saveLibrary(current.documents.filter((entry) => entry.id !== id), deletedIds);
        await safeNotify(() => dropNotifications(dir, (item: { targetId?: string; href?: string }) => item.targetId === id || String(item.href ?? '').includes(id)));
        send(res, 200, { ok: true, deletedIds });
        return;
      }

      if (req.method === 'GET' && url === '/api/activities') {
        send(res, 200, await loadActivities());
        return;
      }

      if (req.method === 'PUT' && url === '/api/activities') {
        if (!user) return send(res, 401, { error: 'auth' });
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}') as { activities?: unknown; categories?: unknown; deletedIds?: unknown };
        const current = await loadActivities();
        const deletedIds = [...new Set([...current.deletedIds, ...readDeletedIds(body.deletedIds)])].slice(0, 2000);
        const blocked = new Set(deletedIds);
        const incoming = (Array.isArray(body.activities) ? body.activities : []).flatMap((item) => {
          const clean = cleanActivity(item);
          return clean && !blocked.has(clean.id) ? [clean] : [];
        });
        const incomingIds = new Set(incoming.map((item) => item.id));
        const currentById = new Map(current.activities.map((item) => [item.id, item]));
        const mergedIncoming = incoming.map((item) => {
          const previous = currentById.get(item.id);
          if (!previous) return item;
          return Date.parse(item.updatedAt || '') >= Date.parse(previous.updatedAt || '') ? item : previous;
        });
        const kept = current.activities.filter((item) => !blocked.has(item.id) && !incomingIds.has(item.id));
        const categories = Array.isArray(body.categories) ? body.categories.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).slice(0, 40) : current.categories;
        const next = { activities: [...mergedIncoming, ...kept].slice(0, 400), categories, deletedIds };
        const saved = await saveActivities(next);
        if (!saved) return send(res, 503, { error: 'storage' });
        send(res, 200, { ...next, initialized: true });
        return;
      }

      if (req.method === 'GET' && url === '/api/feedbacks') {
        const current = await loadFeedbackChat();
        const announcement = cleanAnnouncement(current.announcement, emptyAnnouncement());
        let messages = current.messages;
        let examples = current.examples;
        if (!examples && !current.seeded) {
          messages = placeExamples(messages).filter((message) => !current.deletedIds.includes(String(message.id)));
          examples = true;
          await keepFeedbackChat({ messages, announcement, seeded: true, examples, deletedIds: current.deletedIds });
        }
        send(res, 200, { messages, announcement, seeded: true, examples, deletedIds: current.deletedIds });
        return;
      }

      if (req.method === 'PUT' && url === '/api/feedbacks') {
        const body = JSON.parse((await readBody(req)).toString('utf8')) as { messages?: unknown; announcement?: unknown; removed?: unknown };
        const current = await loadFeedbackChat();
        const removed = new Set((Array.isArray(body.removed) ? body.removed : []).flatMap((id) => {
          const key = String(id ?? '').trim();
          return key.length > 0 && key.length <= 40 ? [key] : [];
        }));
        const incoming = (Array.isArray(body.messages) ? body.messages : []).slice(0, 200).flatMap((item, index) => {
          const message = cleanMessage(item, user, index);
          return message ? [message] : [];
        });
        const allowedRemoved = current.messages.filter((old) => removed.has(String(old.id)) && (old.authorId === user.id || leader)).map((old) => String(old.id));
        const deletedIds = [...new Set([...current.deletedIds, ...allowedRemoved])];
        const blocked = new Set(deletedIds);
        const previous = new Map(current.messages.map((item) => [item.id, item]));
        const incomingById = new Map(incoming.filter((item) => !blocked.has(String(item.id))).map((item) => [item.id, item]));
        const seen = new Set<number>();
        const merged: typeof current.messages = [];
        const leader = isLeader(user);
        const placed = (item: (typeof incoming)[number], old: (typeof current.messages)[number] | undefined) => {
          if (!old) return { ...item, authorId: user.id, a: user.name, rx: mergeReactions(item.rx, undefined, user.name) };
          const owner = old.authorId === user.id;
          const closed = !owner && pollIsClosed(old.pollClosesAt);
          const poll = closed ? old.poll : mergePoll(item.poll, old.poll, user.name, owner);
          const flags = owner ? item : old;
          const rx = mergeReactions(item.rx, old.rx, user.name);
          const next = owner
            ? { ...item, authorId: old.authorId, a: old.a, rx, rep: mergeReplyList(item.rep, old.rep ?? [], user, removed, leader) }
            : { ...old, rx, rep: mergeReplyList(item.rep, old.rep ?? [], user, removed, leader) };
          return attachPoll(next, { poll, pollMultiple: flags.pollMultiple, pollShowVoters: flags.pollShowVoters, pollClosesAt: flags.pollClosesAt });
        };
        for (const old of current.messages) {
          if (blocked.has(String(old.id))) continue;
          if (removed.has(String(old.id)) && (old.authorId === user.id || leader)) continue;
          seen.add(old.id);
          const item = incomingById.get(old.id);
          merged.push(item ? placed(item, old) : old);
        }
        for (const item of incoming) {
          if (seen.has(item.id) || blocked.has(String(item.id))) continue;
          seen.add(item.id);
          merged.push(placed(item, previous.get(item.id)));
        }
        const next = {
          messages: merged.slice(0, 200),
          announcement: leader ? cleanAnnouncement(body.announcement, cleanAnnouncement(current.announcement, emptyAnnouncement())) : cleanAnnouncement(current.announcement, emptyAnnouncement()),
          seeded: true,
          examples: current.examples || current.seeded,
          deletedIds,
        };
        await keepFeedbackChat(next);
        await safeNotify(() => notifyChatDiff(current.messages, next.messages, user));
        send(res, 200, next);
        return;
      }

      if (req.method === 'GET' && url === '/api/journal') {
        const current = await loadJournalDurable();
        const next = presentJournal(current);
        if (current.initialized && (next.articles.length !== current.articles.length || next.deletedIds.length !== current.deletedIds.length)) {
          await keepJournal({ initialized: true, articles: next.articles as Record<string, unknown>[], deletedIds: next.deletedIds, saved: current.saved, documentSaved: current.documentSaved, covers: current.covers });
        }
        send(res, 200, { ...next, covers: current.covers, savedIds: current.saved[user.id] ?? [] });
        return;
      }

      if (req.method === 'PUT' && url === '/api/journal/saved') {
        const body = JSON.parse((await readBody(req)).toString('utf8')) as { ids?: unknown };
        const ids = Array.isArray(body.ids) ? body.ids.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 80).slice(0, 200) : [];
        const current = await loadJournalDurable();
        current.saved[user.id] = ids;
        await keepJournal({ initialized: current.initialized, articles: current.articles as Record<string, unknown>[], deletedIds: current.deletedIds, saved: current.saved, documentSaved: current.documentSaved });
        send(res, 200, { ids });
        return;
      }

      if (req.method === 'PUT' && url === '/api/journal') {
        const body = JSON.parse((await readBody(req)).toString('utf8')) as { articles?: unknown; deletedIds?: unknown; covers?: unknown };
        const current = await loadJournalDurable();
        if (!isLeader(user)) {
          const incoming = (Array.isArray(body.articles) ? body.articles : [])
            .slice(0, 400)
            .map((item) => cleanJournalArticle(item))
            .filter((article): article is NonNullable<ReturnType<typeof cleanJournalArticle>> => article !== null);
          const byId = new Map(incoming.map((article) => [article.id, article]));
          const articles = (current.articles as NonNullable<ReturnType<typeof cleanJournalArticle>>[]).map((article) => {
            const next = byId.get(article.id);
            if (!next) return article;
            return { ...article, comments: next.comments, reactions: next.reactions, reactedBy: next.reactedBy };
          });
          const next = { initialized: true, articles, deletedIds: current.deletedIds, saved: current.saved, documentSaved: current.documentSaved, covers: current.covers };
          await keepJournal(next);
          await safeNotify(() => notifyJournalDiff(current.articles as typeof articles, articles, user));
          send(res, 200, next);
          return;
        }
        const deletedIds = [...new Set([
          ...current.deletedIds,
          ...retiredDrafts,
          ...(Array.isArray(body.deletedIds) ? body.deletedIds.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 80) : []),
        ])].slice(0, 2000);
        const blocked = new Set(deletedIds);
        const articles = (Array.isArray(body.articles) ? body.articles : [])
          .slice(0, 400)
          .map((item) => cleanJournalArticle(item))
          .filter((article): article is NonNullable<ReturnType<typeof cleanJournalArticle>> => article !== null && !blocked.has(article.id));
        const incomingIds = new Set(articles.map((article) => article.id));
        const kept = (current.articles as { id?: string }[]).filter((article) => article?.id && !blocked.has(article.id) && !incomingIds.has(article.id));
        const incomingCovers = Array.isArray(body.covers) ? readCovers(body.covers) : null;
        const covers = incomingCovers === null
          ? current.covers
          : incomingCovers.length === 0 && current.covers.length > 0
            ? current.covers
            : incomingCovers;
        const next = { initialized: true, articles: [...articles, ...kept], deletedIds, saved: current.saved, documentSaved: current.documentSaved, covers };
        await keepJournal(next);
        await safeNotify(() => notifyJournalDiff(current.articles as typeof articles, next.articles as typeof articles, user));
        for (const id of deletedIds) {
          if (!current.deletedIds.includes(id)) await safeNotify(() => dropNotifications(dir, (item: { targetId?: string; href?: string }) => item.targetId === id || String(item.href ?? '').includes(`/announcements/${id}`)));
        }
        send(res, 200, next);
        return;
      }

      if (req.method === 'GET' && url === '/api/recognition') {
        const board = await loadRecognitionBoard();
        send(res, 200, { ...board, items: board.items.filter((item) => canSeeRecognitionItem(item, user)) });
        return;
      }

      if (req.method === 'PUT' && url === '/api/recognition') {
        if (!isLeader(user)) return send(res, 403, { error: 'forbidden' });
        const body = JSON.parse((await readBody(req)).toString('utf8')) as { items?: unknown; deletedIds?: unknown };
        const current = await loadRecognitionBoard();
        const deletedIds = [...new Set([
          ...current.deletedIds,
          ...(Array.isArray(body.deletedIds) ? body.deletedIds.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 80) : []),
        ])].slice(0, 2000);
        const blocked = new Set(deletedIds);
        const incoming = (Array.isArray(body.items) ? body.items : []).flatMap((item) => {
          const clean = cleanRecognitionItem(item);
          return clean && !blocked.has(clean.id) ? [clean] : [];
        });
        const incomingIds = new Set(incoming.map((item) => item.id));
        const kept = current.items.filter((item) => !blocked.has(item.id) && !incomingIds.has(item.id));
        const next = { items: [...incoming, ...kept].slice(0, 400), deletedIds, initialized: true };
        await saveRecognitionBoard(next);
        send(res, 200, { ...next, items: next.items.filter((item) => canSeeRecognitionItem(item, user)) });
        return;
      }

      if (req.method === 'GET' && url === '/api/events') {
        const current = await loadEventsDurable();
        send(res, 200, { events: current.events.filter((item) => canSeeEvent(item, user)), deletedIds: current.deletedIds });
        return;
      }

      if (req.method === 'POST' && url === '/api/events') {
        const body = JSON.parse((await readBody(req)).toString('utf8')) as Partial<AgendaEvent>;
        const parsed = readEvent(body);
        if (!parsed) return send(res, 400, { error: 'fields' });
        if (!isLeader(user) && parsed.type === 'aniversario') return send(res, 403, { error: 'forbidden' });
        const event = isLeader(user) ? { ...parsed, ownerId: parsed.ownerId || user.id } : personalEvent(parsed, user);
        const store = await loadEventsDurable();
        const events = store.events;
        if (store.deletedIds.includes(event.id)) return send(res, 409, { error: 'deleted' });
        if (event.type === 'aniversario' && event.personId) {
          const existing = events.find((item) => item.type === 'aniversario' && item.personId === event.personId);
          if (existing) {
            const updated = { ...event, id: existing.id };
            saveEvents(events.map((item) => item.id === existing.id ? updated : item), store.deletedIds);
            send(res, 200, { event: updated });
            return;
          }
        }
        events.unshift(event);
        saveEvents(events, store.deletedIds);
        send(res, 201, { event });
        return;
      }

      const eventMatch = /^\/api\/events\/([^/]+)$/.exec(url);
      if (eventMatch && (req.method === 'PUT' || req.method === 'DELETE')) {
        const store = await loadEventsDurable();
        const events = store.events;
        const current = events.find((item) => item.id === eventMatch[1]);
        if (req.method === 'DELETE') {
          if (current) {
            const owns = Boolean(current.ownerId) && current.ownerId === user.id;
            if (!isLeader(user) && !owns) return send(res, 403, { error: 'forbidden' });
          } else if (!isLeader(user)) {
            return send(res, 403, { error: 'forbidden' });
          }
          const deletedIds = [...new Set([...store.deletedIds, eventMatch[1]])];
          saveEvents(events.filter((item) => item.id !== eventMatch[1]), deletedIds);
          if (current?.type === 'aniversario') dropBirthday(current.personId, current.personName);
          await safeNotify(() => dropNotifications(dir, (item: { targetId?: string; href?: string }) => item.targetId === eventMatch[1] || String(item.href ?? '').includes(eventMatch[1])));
          send(res, 200, { ok: true, deletedIds });
          return;
        }
        if (!current) return send(res, 404, { error: 'missing' });
        const owns = Boolean(current.ownerId) && current.ownerId === user.id;
        if (!isLeader(user) && !owns) return send(res, 403, { error: 'forbidden' });
        const body = JSON.parse((await readBody(req)).toString('utf8')) as Partial<AgendaEvent>;
        const parsed = readEvent(body, current);
        if (!parsed) return send(res, 400, { error: 'fields' });
        if (!isLeader(user) && parsed.type === 'aniversario') return send(res, 403, { error: 'forbidden' });
        const event = isLeader(user) ? { ...parsed, ownerId: current.ownerId || user.id } : personalEvent({ ...parsed, ownerId: current.ownerId || user.id }, user);
        if (event.type === 'aniversario' && event.personId && events.some((item) => item.id !== current.id && item.type === 'aniversario' && item.personId === event.personId)) {
          return send(res, 409, { error: 'birthday' });
        }
        saveEvents(events.map((item) => item.id === current.id ? event : item), store.deletedIds);
        send(res, 200, { event });
        return;
      }

      send(res, 404, { error: 'not-found' });
    } catch {
      send(res, 400, { error: 'bad-request' });
    }
  };
}
