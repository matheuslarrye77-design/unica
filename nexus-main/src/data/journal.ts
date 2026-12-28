import { LOGIN_REQUIRED } from '@/lib/loginGate';
import { actor, authHeaders, getDemoId } from '@/lib/session';
import { generateId } from '@/lib/utils';
import { toast } from 'sonner';


export type JournalCategory = 'processos' | 'urgente' | 'social' | 'treinamentos';
export type JournalStatus = 'published' | 'draft' | 'removed';
export type JournalMediaKind = 'image' | 'audio' | 'video' | 'document';

export type JournalMedia = {
  id: string;
  name: string;
  kind: JournalMediaKind;
  url: string;
  start?: number;
  duration?: number;
};

export type JournalCommentMedia = {
  kind: 'gif' | 'sticker' | 'image' | 'video' | 'audio' | 'document';
  url: string;
  name?: string;
};

export type JournalCommentBlock =
  | { type: 'text'; text: string }
  | { type: JournalCommentMedia['kind']; url: string; name?: string };

export type JournalComment = {
  id: string;
  author: string;
  authorId?: string;
  text: string;
  date: string;
  replyTo?: string;
  likes?: number;
  likedBy?: string[];
  likedByIds?: string[];
  media?: JournalCommentMedia[];
  blocks?: JournalCommentBlock[];
};

export type JournalArticle = {
  id: string;
  title: string;
  content: string;
  category: JournalCategory;
  cover: string;
  date: string;
  author: string;
  authorId?: string;
  status: JournalStatus;
  pinned: boolean;
  pinnedAt?: string;
  media: JournalMedia[];
  comments: JournalComment[];
  reactions: number;
  reactedBy: string[];
  reactedByIds?: string[];
};

export type JournalDraft = {
  title: string;
  content: string;
  category: JournalCategory;
  cover: string;
  date: string;
  author: string;
  authorId?: string;
  status: JournalStatus;
  pinned: boolean;
  media: JournalMedia[];
};

export const JOURNAL_CATEGORIES: { id: JournalCategory; label: string; description: string }[] = [
  { id: 'processos', label: 'Processos', description: 'Procedimentos, mudanças operacionais e orientações' },
  { id: 'urgente', label: 'Urgente', description: 'Avisos que pedem atenção imediata' },
  { id: 'social', label: 'Social', description: 'Reuniões, eventos e ações internas' },
  { id: 'treinamentos', label: 'Treinamentos', description: 'Cursos, workshops e materiais de aprendizagem' },
];

export const COVER_LIBRARY = [
  { id: 'reuniao', label: 'Reunião', src: '/jornal/capas/reuniao.jpg' },
  { id: 'treinamento', label: 'Treinamento', src: '/jornal/capas/treinamento.jpg' },
  { id: 'palestra', label: 'Palestra', src: '/jornal/capas/palestra.jpg' },
  { id: 'processos', label: 'Processos', src: '/jornal/capas/processos.jpg' },
  { id: 'urgente', label: 'Urgente', src: '/jornal/capas/urgente.jpg' },
  { id: 'evento', label: 'Evento', src: '/jornal/capas/evento.jpg' },
  { id: 'equipe', label: 'Equipe', src: '/jornal/capas/equipe.jpg' },
  { id: 'tecnologia', label: 'Tecnologia', src: '/jornal/capas/tecnologia.jpg' },
  { id: 'calendario', label: 'Calendário', src: '/jornal/capas/calendario.jpg' },
] as const;

export const PIN_LIMIT = 3;
export const SAVE_LIMIT = 200;
export const TITLE_LIMIT = 150;
export const CONTENT_LIMIT = 10000;

export function categoryLocksDate(category: JournalCategory) {
  return category === 'processos' || category === 'urgente';
}

export function canManageJournal(user: { role: string; department?: string }) {
  return /admin|líder|lider|supervis|coordena|diret|vp\b|chief|head|gerente/i.test(user.role);
}

export function categoryLabel(category: JournalCategory) {
  return JOURNAL_CATEGORIES.find((item) => item.id === category)?.label ?? category;
}

// Capas antigas da biblioteca não entram como foto enviada.
const LIBRARY_COVER = /^\/jornal\/(?:capas\/|[^/]+\.svg$)/i;

export type JournalCoverAsset = { id: string; url: string; createdAt: string };

let coverAssets: JournalCoverAsset[] = [];
let inlineAssets: JournalCoverAsset[] = [];
let deletedIds: string[] = [];
let savedIds: string[] = [];

export function journalCovers(): JournalCoverAsset[] {
  return coverAssets;
}

export function resolveJournalAsset(value: string) {
  if (!value.startsWith('lib:')) return value;
  const id = value.slice(4);
  return journalCovers().find((item) => item.id === id)?.url
    ?? inlineAssets.find((item) => item.id === id)?.url
    ?? '';
}

function writeCovers(next: JournalCoverAsset[]) {
  coverAssets = next.slice(0, 40);
  notify();
}

export function saveJournalCover(url: string) {
  const asset: JournalCoverAsset = { id: generateId(), url, createdAt: new Date().toISOString() };
  writeCovers([asset, ...journalCovers()]);
  pushJournal();
  return asset;
}

function durableCover(url: string) {
  return url.startsWith('/api/') || url.startsWith('/jornal/') || url.startsWith('https://') || url.startsWith('http://');
}

function shareableCovers() {
  const seen = new Set<string>();
  return [...journalCovers(), ...inlineAssets].filter((item) => {
    if (!item.id || seen.has(item.id) || !durableCover(item.url)) return false;
    seen.add(item.id);
    return true;
  });
}

function adoptRemoteCovers(remote: JournalCoverAsset[]) {
  const remoteIds = new Set(remote.map((item) => item.id));
  const localOnly = pushing || dirty ? coverAssets.filter((item) => !remoteIds.has(item.id) && durableCover(item.url)) : [];
  writeCovers([...localOnly, ...remote].sort((left, right) => right.createdAt.localeCompare(left.createdAt)));
}

const pendingEditorCovers = new Map<string, string>();

export function rememberJournalCover(articleId: string, cover: string) {
  if (!articleId) return;
  if (cover) pendingEditorCovers.set(articleId, cover);
  else pendingEditorCovers.delete(articleId);
}

export function pendingJournalCover(articleId: string) {
  return pendingEditorCovers.get(articleId) ?? '';
}

export function forgetJournalCover(articleId: string) {
  if (articleId) pendingEditorCovers.delete(articleId);
}

export function saveJournalInline(url: string) {
  const asset: JournalCoverAsset = { id: generateId(), url, createdAt: new Date().toISOString() };
  inlineAssets = [asset, ...inlineAssets].slice(0, 200);
  if (durableCover(url)) writeCovers([asset, ...journalCovers().filter((item) => item.id !== asset.id)]);
  else notify();
  return asset;
}

export function deleteJournalCover(id: string) {
  writeCovers(journalCovers().filter((item) => item.id !== id));
  pushJournal();
}

export function chosenCover(cover: string) {
  const value = resolveJournalAsset(cover.trim());
  if (!value || LIBRARY_COVER.test(value)) return '';
  if (value.startsWith('data:image/') || value.startsWith('blob:') || value.startsWith('/api/') || value.startsWith('http://') || value.startsWith('https://') || value.startsWith('/')) return value;
  return '';
}

export function isUserCover(cover: string) {
  return Boolean(chosenCover(cover));
}

export function articleCover(article: Pick<JournalArticle, 'cover' | 'media'>) {
  const cover = chosenCover(article.cover);
  if (cover) return cover;
  const image = article.media.find((item) => item.kind === 'image' && chosenCover(item.url));
  return image ? chosenCover(image.url) : '';
}

const PIECE_MARK = /\{\{(?:img:lib:[a-z0-9]+|file:(?:video|audio|document):[^}]+)\}\}/g;

export function journalPlainText(content: string) {
  return content.replace(PIECE_MARK, ' ').replace(/\s+/g, ' ').trim();
}

export type JournalPiece =
  | { id: string; kind: 'text'; text: string }
  | { id: string; kind: 'image'; ref: string }
  | { id: string; kind: 'video' | 'audio' | 'document'; url: string; name: string; start?: number; duration?: number };

function isFilePiece(piece: JournalPiece): piece is Extract<JournalPiece, { kind: 'video' | 'audio' | 'document' }> {
  return piece.kind === 'video' || piece.kind === 'audio' || piece.kind === 'document';
}

export function parseJournalPieces(content: string): JournalPiece[] {
  const parts = content.split(/(\{\{img:lib:[a-z0-9]+\}\}|\{\{file:(?:video|audio|document):[^}]+\}\})/g).filter((part) => part !== '');
  if (parts.length === 0) return [{ id: 'texto', kind: 'text', text: '' }];
  const pieces: JournalPiece[] = [];
  parts.forEach((part, index) => {
    const mark = part.match(/^\{\{img:(lib:[a-z0-9]+)\}\}$/);
    if (mark?.[1]) {
      const previous = pieces[pieces.length - 1];
      if (!previous || previous.kind !== 'text') pieces.push({ id: `gap-${index}`, kind: 'text', text: '' });
      pieces.push({ id: `img-${index}`, kind: 'image', ref: mark[1] });
      return;
    }
    const file = part.match(/^\{\{file:(video|audio|document):([^}]+)\}\}$/);
    if (file?.[1] === 'video' || file?.[1] === 'audio' || file?.[1] === 'document') {
      const previous = pieces[pieces.length - 1];
      if (!previous || previous.kind !== 'text') pieces.push({ id: `gap-${index}`, kind: 'text', text: '' });
      pieces.push({ id: `file-${index}`, kind: file[1], url: file[2] ?? '', name: '' });
      return;
    }
    pieces.push({ id: `texto-${index}`, kind: 'text', text: part });
  });
  if (pieces[0]?.kind !== 'text') pieces.unshift({ id: 'texto-inicio', kind: 'text', text: '' });
  if (pieces[pieces.length - 1]?.kind !== 'text') pieces.push({ id: 'texto-fim', kind: 'text', text: '' });
  return pieces;
}

export function serializeJournalPieces(pieces: JournalPiece[]) {
  return pieces
    .map((piece) => {
      if (piece.kind === 'text') return piece.text.replace(/\u200B/g, '');
      if (piece.kind === 'image') return `{{img:${piece.ref}}}`;
      return piece.url ? `{{file:${piece.kind}:${piece.url}}}` : '';
    })
    .join('');
}

export function hydrateJournalPieces(content: string, media: JournalMedia[]) {
  return parseJournalPieces(content).map((piece) => {
    if (!isFilePiece(piece)) return piece;
    const known = media.find((item) => item.kind === piece.kind && item.url === piece.url);
    if (!known) return piece;
    return { ...piece, name: known.name || piece.name, start: known.start, duration: known.duration };
  });
}

export function readingMinutes(content: string) {
  const words = journalPlainText(content).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 180));
}

export function articleSummary(content: string) {
  const clean = journalPlainText(content);
  return clean.length > 160 ? `${clean.slice(0, 157)}…` : clean;
}

export function mediaKind(file: File): JournalMediaKind {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('audio/')) return 'audio';
  if (file.type.startsWith('video/')) return 'video';
  return 'document';
}

function readDeleted(): string[] {
  return deletedIds;
}

function rememberDeleted(id: string) {
  deletedIds = [...new Set([...deletedIds, id])];
}

let articles: JournalArticle[] = [];

function parkDescriptionImages() {
  const covers = coverAssets;
  if (!covers.length) return;
  const coverIds = new Set(articles.flatMap((article) => (article.cover.startsWith('lib:') ? [article.cover.slice(4)] : [])));
  const descriptionIds = new Set<string>();
  articles.forEach((article) => {
    for (const match of article.content.matchAll(/\{\{img:lib:([a-z0-9]+)\}\}/g)) {
      if (match[1]) descriptionIds.add(match[1]);
    }
  });
  const moveIds = new Set([...descriptionIds].filter((id) => !coverIds.has(id)));
  if (!moveIds.size) return;
  const moving = covers.filter((item) => moveIds.has(item.id));
  if (!moving.length) return;
  const known = new Set(inlineAssets.map((item) => item.id));
  coverAssets = covers.filter((item) => !moveIds.has(item.id));
  inlineAssets = [...moving.filter((item) => !known.has(item.id)), ...inlineAssets];
}

parkDescriptionImages();
const listeners = new Set<() => void>();

function commit(next: JournalArticle[]) {
  if (typeof window !== 'undefined' && !remoteReady) {
    toast.error('O jornal ainda está carregando.');
    return false;
  }
  const previous = articles;
  articles = next;
  listeners.forEach((listener) => listener());
  void pushJournal().then((saved) => {
    if (saved) return;
    articles = previous;
    listeners.forEach((listener) => listener());
    toast.error('Os dados não foram salvos.');
  });
  return true;
}

function notify() {
  articles = articles.slice();
  listeners.forEach((listener) => listener());
}

export function getJournalArticles() {
  return articles;
}

export function subscribeJournal(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function pinnedArticles(list = articles) {
  return list
    .filter((article) => article.status === 'published' && article.pinned)
    .sort((a, b) => (b.pinnedAt ?? b.date).localeCompare(a.pinnedAt ?? a.date))
    .slice(0, PIN_LIMIT);
}

function withPin(list: JournalArticle[], id: string, pinned: boolean, stamp?: string) {
  if (!pinned) {
    return { list: list.map((article) => (article.id === id ? { ...article, pinned: false, pinnedAt: undefined } : article)), replacedId: undefined as string | undefined };
  }
  let next = list;
  const current = next.find((article) => article.id === id);
  const already = Boolean(current?.pinned && stamp);
  let replacedId: string | undefined;
  if (!already) {
    const pinnedOnes = next.filter((article) => article.pinned && article.status === 'published' && article.id !== id);
    if (pinnedOnes.length >= PIN_LIMIT) {
      const oldest = [...pinnedOnes].sort((a, b) => (a.pinnedAt ?? a.date).localeCompare(b.pinnedAt ?? b.date))[0];
      replacedId = oldest?.id;
      if (oldest) next = next.map((article) => (article.id === oldest.id ? { ...article, pinned: false, pinnedAt: undefined } : article));
    }
  }
  const pinnedAt = stamp ?? new Date().toISOString();
  next = next.map((article) => (article.id === id ? { ...article, pinned: true, pinnedAt } : article));
  return { list: next, replacedId };
}

function fitJournalContent(content: string) {
  if (journalPlainText(content).length <= CONTENT_LIMIT) return content;
  let used = 0;
  const pieces = parseJournalPieces(content).map((piece) => {
    if (piece.kind !== 'text') return piece;
    const text = piece.text.slice(0, Math.max(0, CONTENT_LIMIT - used));
    used += text.length;
    return { ...piece, text };
  });
  return serializeJournalPieces(pieces);
}

function localToday() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function localDay(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function publicationDate(category: JournalCategory, value: string, previous?: string) {
  const today = localToday();
  const day = localDay(value);
  if (categoryLocksDate(category)) return `${today}T12:00:00`;
  if (day < today) {
    if (previous && localDay(previous) === day) return previous.includes('T') ? previous : `${day}T12:00:00`;
    return `${today}T12:00:00`;
  }
  return value.includes('T') ? value : `${value}T12:00:00`;
}

export function saveJournalArticle(draft: JournalDraft, id?: string) {
  const current = id ? articles.find((article) => article.id === id) : undefined;
  const articleId = id ?? generateId();
  const next: JournalArticle = {
    id: articleId,
    title: draft.title.trim().slice(0, TITLE_LIMIT),
    content: fitJournalContent(draft.content),
    category: draft.category,
    cover: resolveJournalAsset(draft.cover) || draft.cover,
    date: new Date(publicationDate(draft.category, draft.date, current?.date)).toISOString(),
    author: draft.author.trim(),
    authorId: draft.authorId || current?.authorId,
    status: draft.status,
    pinned: false,
    pinnedAt: current?.pinnedAt,
    media: draft.media.slice(0, 8),
    comments: current?.comments ?? [],
    reactions: current?.reactions ?? 0,
    reactedBy: current?.reactedBy ?? [],
    ...(current?.reactedByIds ? { reactedByIds: current.reactedByIds } : {}),
  };
  if (draft.media.length > 8) {
    toast.error('A publicação pode ter até 8 arquivos.');
    return { ok: false as const, article: current ?? next, replacedId: undefined };
  }
  const listed = id ? articles.map((article) => (article.id === id ? next : article)) : [next, ...articles];
  const pinned = withPin(listed, articleId, draft.pinned && draft.status === 'published', current?.pinned ? current.pinnedAt : undefined);
  if (!commit(pinned.list)) return { ok: false as const, article: current ?? next, replacedId: undefined };
  return { ok: true as const, article: pinned.list.find((article) => article.id === articleId) ?? next, replacedId: pinned.replacedId };
}

function writeSaved(ids: string[]) {
  savedIds = [...new Set(ids.filter((item) => typeof item === 'string' && item))].slice(0, SAVE_LIMIT);
  notify();
  return savedIds;
}

async function pushSaved(ids: string[]) {
  if (typeof window === 'undefined') return false;
  try {
    const response = await fetch('/api/journal/saved', {
      method: 'PUT',
      credentials: 'include',
      headers: journalHeaders(),
      body: JSON.stringify({ ids }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

function dropSaved(id: string) {
  const previous = savedJournalIds();
  const saved = writeSaved(previous.filter((item) => item !== id));
  void pushSaved(saved).then((ok) => {
    if (ok) return;
    writeSaved(previous);
    toast.error('Não foi possível atualizar os salvos.');
  });
}

export function deleteJournalArticle(id: string) {
  const current = articles.find((article) => article.id === id);
  if (!current || current.status !== 'draft') return false;
  rememberDeleted(id);
  if (!commit(articles.filter((article) => article.id !== id))) {
    deletedIds = deletedIds.filter((item) => item !== id);
    return false;
  }
  dropSaved(id);
  return true;
}

export function archiveJournalArticle(id: string) {
  const current = articles.find((article) => article.id === id);
  if (!current || current.status !== 'published') return false;
  return commit(articles.map((article) => (article.id === id ? { ...article, status: 'removed' as const, pinned: false, pinnedAt: undefined } : article)));
}

export function restoreJournalArticle(id: string) {
  const current = articles.find((article) => article.id === id);
  if (!current || current.status !== 'removed') return false;
  return commit(articles.map((article) => (article.id === id ? { ...article, status: 'published' as const, pinned: false, pinnedAt: undefined } : article)));
}

export function purgeJournalArticle(id: string) {
  const current = articles.find((article) => article.id === id);
  if (!current || current.status !== 'removed') return false;
  rememberDeleted(id);
  if (!commit(articles.filter((article) => article.id !== id))) {
    deletedIds = deletedIds.filter((item) => item !== id);
    return false;
  }
  dropSaved(id);
  return true;
}

export function toggleJournalPin(id: string) {
  const article = articles.find((item) => item.id === id);
  if (!article || article.status !== 'published') return { ok: false as const };
  const pinned = withPin(articles, id, !article.pinned, article.pinned ? article.pinnedAt : undefined);
  if (!commit(pinned.list)) return { ok: false as const };
  return { ok: true as const, pinned: !article.pinned, replacedId: pinned.replacedId };
}

function readSavedIds() {
  return savedIds;
}

export function savedJournalIds() {
  return readSavedIds().slice(0, SAVE_LIMIT);
}

export function trimSavedJournal() {
  const ids = readSavedIds();
  if (ids.length <= SAVE_LIMIT) return ids;
  return writeSaved(ids.slice(0, SAVE_LIMIT));
}

export function toggleJournalSave(id: string) {
  if (typeof window !== 'undefined' && !remoteReady) {
    toast.error('O jornal ainda está carregando.');
    return savedJournalIds().includes(id);
  }
  const current = readSavedIds();
  const next = writeSaved(current.includes(id) ? current.filter((item) => item !== id) : [id, ...current]);
  void pushSaved(next).then((saved) => {
    if (saved) return;
    writeSaved(current);
    toast.error('Não foi possível salvar a publicação.');
  });
  return next.includes(id);
}

function reactedByUser(article: JournalArticle, name: string, userId?: string) {
  if (userId && (article.reactedByIds ?? []).includes(userId)) return true;
  return article.reactedBy.includes(name);
}

export function journalReacted(article: JournalArticle, name: string, userId?: string) {
  return reactedByUser(article, name, userId);
}

export function journalCommentLiked(comment: JournalComment, name: string, userId?: string) {
  if (userId && (comment.likedByIds ?? []).includes(userId)) return true;
  return (comment.likedBy ?? []).includes(name);
}

export function journalCommentMine(comment: JournalComment, name: string, userId?: string) {
  if (comment.authorId) return Boolean(userId) && comment.authorId === userId;
  return comment.author === name;
}

export function toggleJournalReaction(id: string, name: string, userId?: string) {
  commit(articles.map((article) => {
    if (article.id !== id) return article;
    const reacted = reactedByUser(article, name, userId);
    const reactedBy = reacted ? article.reactedBy.filter((person) => person !== name) : [...article.reactedBy, name];
    const reactedByIds = userId
      ? (reacted ? (article.reactedByIds ?? []).filter((item) => item !== userId) : [...new Set([...(article.reactedByIds ?? []), userId])])
      : article.reactedByIds;
    return {
      ...article,
      reactedBy,
      ...(reactedByIds ? { reactedByIds } : {}),
      reactions: Math.max(0, article.reactions + (reacted ? -1 : 1)),
    };
  }));
}

export function addJournalComment(id: string, author: string, text: string, replyTo?: string, media?: JournalCommentMedia[], blocks?: JournalCommentBlock[], authorId?: string) {
  const plain = text.trim();
  if (plain.length > 2000) {
    toast.error('O comentário pode ter até 2000 caracteres.');
    return false;
  }
  const pieces = (media ?? []).filter((item) => item.url && !item.url.startsWith('blob:')).slice(0, 8);
  const saved: JournalCommentBlock[] = [];
  (blocks ?? []).forEach((block) => {
    if (saved.length >= 24) return;
    if (block.type === 'text') {
      if (block.text.length > 2000) return;
      if (block.text.trim() || block.text.includes('\n')) saved.push({ type: 'text', text: block.text });
      return;
    }
    if (block.url && !block.url.startsWith('blob:')) saved.push(block);
  });
  if ((blocks ?? []).some((block) => block.type === 'text' && block.text.length > 2000)) {
    toast.error('O comentário pode ter até 2000 caracteres.');
    return false;
  }
  const comment: JournalComment = {
    id: generateId(),
    author,
    ...(authorId ? { authorId } : {}),
    text: plain,
    date: new Date().toISOString(),
    replyTo,
    likes: 0,
    likedBy: [],
    likedByIds: [],
    media: pieces,
    ...(saved.length ? { blocks: saved } : {}),
  };
  if (!comment.text && pieces.length === 0 && saved.length === 0) return false;
  const current = articles.find((article) => article.id === id);
  if ((current?.comments.length ?? 0) >= 200) {
    toast.error('Esta publicação já tem 200 comentários.');
    return false;
  }
  return commit(articles.map((article) => (article.id === id ? { ...article, comments: [...article.comments, comment] } : article)));
}

export function deleteJournalComment(articleId: string, commentId: string) {
  const article = articles.find((item) => item.id === articleId);
  const comment = article?.comments.find((item) => item.id === commentId);
  if (!article || !comment) return false;
  const me = actor();
  if (!journalCommentMine(comment, me.name, me.id) && !canManageJournal(me)) return false;
  return commit(articles.map((item) => (item.id === articleId ? { ...item, comments: item.comments.filter((entry) => entry.id !== commentId && entry.replyTo !== commentId) } : item)));
}

export function toggleJournalCommentLike(articleId: string, commentId: string, name: string, userId?: string) {
  commit(articles.map((article) => {
    if (article.id !== articleId) return article;
    return {
      ...article,
      comments: article.comments.map((comment) => {
        if (comment.id !== commentId) return comment;
        const likedBy = comment.likedBy ?? [];
        const likedByIds = comment.likedByIds ?? [];
        const liked = journalCommentLiked(comment, name, userId);
        const next = liked ? likedBy.filter((person) => person !== name) : [...likedBy, name];
        const nextIds = userId ? (liked ? likedByIds.filter((item) => item !== userId) : [...new Set([...likedByIds, userId])]) : likedByIds;
        return { ...comment, likedBy: next, likedByIds: nextIds, likes: Math.max(0, (comment.likes ?? 0) + (liked ? -1 : 1)) };
      }),
    };
  }));
}

let remoteReady = false;
let coversReady = false;
let dirty = false;
let pushing = false;
let journalWrite = 0;

function journalHeaders() {
  return { ...authHeaders(), ...(LOGIN_REQUIRED ? {} : { 'x-unica-demo': getDemoId() }) };
}

function isArticle(value: unknown): value is JournalArticle {
  if (!value || typeof value !== 'object') return false;
  const item = value as JournalArticle;
  return typeof item.id === 'string' && typeof item.title === 'string' && typeof item.status === 'string';
}

let pushWait: Promise<boolean> | null = null;
let hydrateWait: Promise<void> | null = null;

async function pushJournal(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!remoteReady) {
    dirty = true;
    await hydrateJournal();
    if (!remoteReady) return false;
  }
  if (pushing && pushWait) {
    dirty = true;
    await pushWait;
    if (!dirty && articles) return true;
    return pushJournal();
  }
  dirty = false;
  pushing = true;
  const snapshot = articles;
  const deletedIds = readDeleted();
  pushWait = (async () => {
    try {
      const response = await fetch('/api/journal', {
        method: 'PUT',
        credentials: 'include',
        headers: journalHeaders(),
        body: JSON.stringify({ articles: snapshot, deletedIds, ...(coversReady ? { covers: shareableCovers() } : {}) }),
      });
      pushing = false;
      if (!response.ok) {
        dirty = true;
        return false;
      }
      journalWrite += 1;
      if (dirty || articles !== snapshot) return pushJournal();
      return true;
    } catch {
      pushing = false;
      dirty = true;
      return false;
    } finally {
      pushWait = null;
    }
  })();
  return pushWait;
}

function adoptJournal(list: JournalArticle[]) {
  articles = list;
  listeners.forEach((listener) => listener());
}

async function hydrateJournal() {
  if (typeof window === 'undefined') return;
  if (hydrateWait) return hydrateWait;
  hydrateWait = runHydrate().finally(() => {
    hydrateWait = null;
  });
  return hydrateWait;
}

async function runHydrate() {
  const seen = journalWrite;
  try {
    const response = await fetch('/api/journal', { credentials: 'include', headers: journalHeaders() });
    if (!response.ok) {
      remoteReady = false;
      return;
    }
    const data = await response.json() as { initialized?: boolean; articles?: unknown[]; deletedIds?: unknown[]; savedIds?: unknown[]; covers?: unknown[] };
    if (remoteReady && (seen !== journalWrite || pushing || dirty)) return;
    if (!data.initialized || !Array.isArray(data.articles)) return;
    const remoteSaved = Array.isArray(data.savedIds) ? data.savedIds.filter((id): id is string => typeof id === 'string') : [];
    writeSaved(remoteSaved);
    const remoteCovers = Array.isArray(data.covers) ? data.covers.flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const row = item as { id?: unknown; url?: unknown; createdAt?: unknown };
      const id = typeof row.id === 'string' ? row.id : '';
      const url = typeof row.url === 'string' ? row.url : '';
      const createdAt = typeof row.createdAt === 'string' ? row.createdAt : '';
      if (!id || !durableCover(url)) return [];
      return [{ id, url, createdAt }];
    }) : [];
    adoptRemoteCovers(remoteCovers);
    coversReady = true;
    const remoteDeleted = Array.isArray(data.deletedIds) ? data.deletedIds.filter((id): id is string => typeof id === 'string') : [];
    deletedIds = remoteDeleted;
    const blocked = new Set(remoteDeleted);
    const remote = data.articles.filter(isArticle).filter((article) => !blocked.has(article.id));
    adoptJournal(remote);
    remoteReady = true;
  } catch {
    remoteReady = false;
  }
}

if (typeof window !== 'undefined') {
  void hydrateJournal();
  window.setInterval(() => { void hydrateJournal(); }, 20000);
}
