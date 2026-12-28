import type { SocialPost } from '@/components/social/types';
import { LOGIN_REQUIRED } from '@/lib/loginGate';
import { authHeaders, getDemoId, getSessionUser } from '@/lib/session';
import { foldTeam } from '@/lib/teamDirectory';

const DIRECT = 4 * 1024 * 1024;

export type Repost = {
  id: string;
  userId: string;
  userName: string;
  avatar: string;
  originalId: string;
  note: string;
  createdAt: string;
};

function demoHeaders(): Record<string, string> {
  return LOGIN_REQUIRED ? {} : { 'x-unica-demo': getDemoId() };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, credentials: 'include', headers: { ...authHeaders(), ...demoHeaders(), ...init?.headers } });
  if (!response.ok) {
    const data = await response.json().catch(() => null) as { error?: unknown; message?: unknown } | null;
    const code = typeof data?.error === 'string' && data.error.trim() ? data.error.trim() : String(response.status);
    throw new Error(code);
  }
  return response.json() as Promise<T>;
}

export function isImageFile(file: File) {
  const kind = classifyFile(file);
  return kind === 'image' || kind === 'gif';
}

export function classifyFile(file: File): 'image' | 'gif' | 'video' | 'audio' | 'document' {
  const type = file.type.split(';')[0].trim().toLowerCase();
  const name = file.name.toLowerCase();
  if (name.endsWith('.mp3') || name.endsWith('.wav') || name.endsWith('.m4a') || name.endsWith('.aac') || type.startsWith('audio/')) return 'audio';
  if (name.endsWith('.ogg') && type !== 'video/ogg') return 'audio';
  if (type === 'image/gif' || name.endsWith('.gif')) return 'gif';
  if (type.startsWith('image/') || /\.(png|jpe?g|webp)$/.test(name)) return 'image';
  if (type.startsWith('video/') || /\.(mp4|m4v|mov|mkv|3gp|avi|mpeg|mpg)$/.test(name) || (name.endsWith('.webm') && !type.startsWith('audio/'))) return 'video';
  return 'document';
}

function fileMime(file: File) {
  const type = file.type.split(';')[0].trim().toLowerCase();
  const name = file.name.toLowerCase();
  if (name.endsWith('.mp3')) return 'audio/mpeg';
  if (name.endsWith('.wav')) return 'audio/wav';
  if (name.endsWith('.m4a') || name.endsWith('.aac')) return 'audio/mp4';
  if (type.startsWith('audio/')) return type;
  if (name.endsWith('.ogg') && type !== 'video/ogg') return 'audio/ogg';
  if (name.endsWith('.wmv') || name.endsWith('.asf') || type === 'video/x-ms-wmv' || type === 'video/x-ms-asf') return 'video/x-ms-wmv';
  if (type === 'application/mp4') return 'video/mp4';
  if (type === 'image/jpg' || type === 'image/pjpeg' || type === 'image/x-citrix-jpeg') return 'image/jpeg';
  if (type === 'image/x-png') return 'image/png';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.gif')) return 'image/gif';
  if (type && type !== 'application/octet-stream') return type;
  if (name.endsWith('.mp4') || name.endsWith('.m4v')) return 'video/mp4';
  if (name.endsWith('.mov')) return 'video/quicktime';
  if (name.endsWith('.webm')) return 'video/webm';
  if (name.endsWith('.mkv')) return 'video/x-matroska';
  if (name.endsWith('.3gp')) return 'video/3gpp';
  if (name.endsWith('.avi')) return 'video/x-msvideo';
  if (name.endsWith('.mpeg') || name.endsWith('.mpg')) return 'video/mpeg';
  if (name.endsWith('.ogg')) return 'video/ogg';
  return 'application/octet-stream';
}

async function confirmStored(result: { url: string; name: string; mime: string }) {
  if (!result?.url || !result.url.startsWith('/api/uploads/up-')) throw new Error('storage');
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const response = await fetch(result.url, { credentials: 'include', cache: 'no-store', headers: { Range: 'bytes=0-1' } });
      if (response.ok || response.status === 206) {
        const bytes = await response.arrayBuffer();
        if (bytes.byteLength) return result;
      }
    } catch {
      /* o arquivo pode ainda estar ficando disponível */
    }
    await new Promise((resolve) => window.setTimeout(resolve, 250 * (attempt + 1)));
  }
  throw new Error('storage');
}

export async function uploadMedia(file: File, onProgress?: (ratio: number) => void) {
  try {
    return await confirmStored(await uploadOnce(file, onProgress));
  } catch {
    return confirmStored(await uploadOnce(file, onProgress));
  }
}

function shrinkPhoto(file: File): Promise<File> {
  const mime = fileMime(file);
  if (!mime.startsWith('image/') || mime === 'image/gif' || file.size <= DIRECT) return Promise.resolve(file);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    const finish = (next: File) => {
      URL.revokeObjectURL(url);
      resolve(next);
    };
    img.onload = () => {
      let width = img.naturalWidth;
      let height = img.naturalHeight;
      const edge = Math.max(width, height);
      if (edge > 2048) {
        const scale = 2048 / edge;
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
      }
      let quality = 0.86;
      let tries = 0;
      const attempt = () => {
        tries += 1;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(file);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob((blob) => {
          if (!blob) {
            finish(file);
            return;
          }
          const smallEnough = blob.size <= 3.5 * 1024 * 1024;
          if (smallEnough || tries >= 8) {
            const name = file.name.replace(/\.\w+$/, '') + '.jpg';
            finish(blob.size < file.size ? new File([blob], name, { type: 'image/jpeg' }) : file);
            return;
          }
          if (quality > 0.5) quality -= 0.12;
          else {
            width = Math.max(1, Math.round(width * 0.82));
            height = Math.max(1, Math.round(height * 0.82));
          }
          attempt();
        }, 'image/jpeg', quality);
      };
      attempt();
    };
    img.onerror = () => finish(file);
    img.src = url;
  });
}

async function uploadOnce(file: File, onProgress?: (ratio: number) => void) {
  const prepared = await shrinkPhoto(file);
  const mime = fileMime(prepared);
  if (prepared.size <= DIRECT) return sendDirect(prepared, mime, onProgress);
  const started = await request<{ id: string; chunkSize: number }>('/api/uploads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: prepared.name, mime, size: prepared.size }),
  });
  const chunkSize = started.chunkSize || 1024 * 1024;
  let offset = 0;
  let finished: { url: string; name: string; mime: string } | null = null;
  while (offset < prepared.size) {
    const slice = prepared.slice(offset, Math.min(prepared.size, offset + chunkSize));
    const body = await sendChunk(started.id, slice, offset, (loaded) => {
      onProgress?.(prepared.size === 0 ? 1 : (offset + loaded) / prepared.size);
    });
    if (body.conflict) {
      if (body.received == null || body.received <= offset) throw new Error('409');
      offset = body.received;
      onProgress?.(prepared.size === 0 ? 1 : offset / prepared.size);
      continue;
    }
    offset += slice.size;
    onProgress?.(prepared.size === 0 ? 1 : offset / prepared.size);
    if (body.url) finished = { url: body.url, name: body.name || prepared.name, mime: body.mime || mime };
  }
  if (finished) return finished;
  return request<{ url: string; name: string; mime: string }>(`/api/uploads/${started.id}`, { method: 'POST' });
}

function sendDirect(file: File, mime: string, onProgress?: (ratio: number) => void) {
  return new Promise<{ url: string; name: string; mime: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/uploads');
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', mime);
    xhr.setRequestHeader('x-upload-direct', '1');
    xhr.setRequestHeader('x-upload-name', encodeURIComponent(file.name));
    const demo = demoHeaders();
    if (demo['x-unica-demo']) xhr.setRequestHeader('x-unica-demo', demo['x-unica-demo']);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(String(xhr.status)));
        return;
      }
      resolve(JSON.parse(xhr.responseText) as { url: string; name: string; mime: string });
    };
    xhr.onerror = () => reject(new Error('network'));
    xhr.send(file);
  });
}

function sendChunk(id: string, blob: Blob, offset: number, onProgress?: (loaded: number) => void) {
  return new Promise<{ url?: string; name?: string; mime?: string; received?: number; conflict?: boolean }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', `/api/uploads/${id}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('x-upload-offset', String(offset));
    const demo = demoHeaders();
    if (demo['x-unica-demo']) xhr.setRequestHeader('x-unica-demo', demo['x-unica-demo']);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded);
    };
    xhr.onload = () => {
      let data: { url?: string; name?: string; mime?: string; received?: number } = {};
      try {
        data = JSON.parse(xhr.responseText || '{}') as { url?: string; name?: string; mime?: string; received?: number };
      } catch {
        data = {};
      }
      if (xhr.status === 409 && Number.isFinite(Number(data.received))) {
        resolve({ conflict: true, received: Number(data.received) });
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(String(xhr.status)));
        return;
      }
      resolve(data);
    };
    xhr.onerror = () => reject(new Error('network'));
    xhr.send(blob);
  });
}

type FeedPayload = { posts: SocialPost[]; reposts: Repost[] };

function feedCacheKey() {
  const owner = LOGIN_REQUIRED ? (getSessionUser()?.id ?? '') : getDemoId();
  return owner ? `unica-feed-cache:${owner}` : '';
}

export function readCachedFeed(): FeedPayload | null {
  const key = feedCacheKey();
  if (!key) return null;
  try {
    const parsed = JSON.parse(sessionStorage.getItem(key) ?? 'null') as FeedPayload | null;
    if (!parsed || !Array.isArray(parsed.posts) || !Array.isArray(parsed.reposts)) return null;
    return applySavedVotes(parsed);
  } catch {
    return null;
  }
}

function writeCachedFeed(feed: FeedPayload) {
  const key = feedCacheKey();
  if (!key) return;
  try {
    sessionStorage.setItem(key, JSON.stringify({ posts: feed.posts, reposts: feed.reposts }));
  } catch {
    /* o mural continua pela rede se o cache local encher */
  }
}

type SavedVote = {
  votedId?: string | null;
  votedIds?: string[];
  poll?: SocialPost['poll'];
};

function voteCacheKey() {
  const owner = LOGIN_REQUIRED ? (getSessionUser()?.id ?? '') : getDemoId();
  return owner ? `unica-feed-votes:${owner}` : '';
}

function voteIds(post: Pick<SocialPost, 'votedId' | 'votedIds'>) {
  return [...(post.votedIds?.length ? post.votedIds : post.votedId ? [post.votedId] : [])].sort().join('|');
}

function readSavedVotes() {
  const key = voteCacheKey();
  if (!key) return {} as Record<string, SavedVote>;
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, SavedVote>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function rememberVote(post: SocialPost) {
  const key = voteCacheKey();
  if (!key || !post.poll) return;
  const saved = readSavedVotes();
  saved[post.id] = {
    votedId: post.votedId ?? null,
    votedIds: post.votedIds ?? (post.votedId ? [post.votedId] : []),
    poll: post.poll,
  };
  try {
    localStorage.setItem(key, JSON.stringify(saved));
  } catch {
    /* o voto continua na tela mesmo se o navegador recusar o armazenamento */
  }
}

function applySavedVotes(feed: FeedPayload): FeedPayload {
  const saved = readSavedVotes();
  return {
    ...feed,
    posts: feed.posts.map((post) => {
      const vote = saved[post.id];
      if (!vote || !post.poll) return post;
      if (voteIds(post) === voteIds(vote)) return post;
      const votedIds = vote.votedIds?.length ? vote.votedIds : vote.votedId ? [vote.votedId] : [];
      return {
        ...post,
        votedId: vote.votedId ?? votedIds[0] ?? null,
        votedIds,
        poll: vote.poll?.length ? vote.poll : post.poll,
      };
    }),
  };
}

let feedInflight: Promise<FeedPayload> | null = null;

export function loadFeed() {
  if (!feedInflight) {
    feedInflight = request<FeedPayload>('/api/feed').then((feed) => {
      const next = applySavedVotes(feed);
      writeCachedFeed(next);
      return next;
    }).finally(() => {
      feedInflight = null;
    });
  }
  return feedInflight;
}

export function createFeedPost(body: { body: string; image?: string; images?: string[]; blocks?: SocialPost['blocks']; attachment?: SocialPost['attachment']; attachments?: SocialPost['attachments']; poll?: SocialPost['poll']; pollMultiple?: boolean; pollShowVoters?: boolean; pollClosesAt?: string; kind?: 'recognition' | 'announcement'; recognizedName?: string; recognizedId?: string; recognizedBy?: string; receivedRecognition?: boolean; tag?: string; audience?: 'team' | 'management'; mood?: string; moodAudience?: 'team' | 'management' | 'self'; shareMood?: boolean; bannerTitle?: string; journalHref?: string; journalCategory?: string; journalExcerpt?: string; caption?: string; comment?: string; nonce?: string }) {
  return request<{ post: SocialPost }>('/api/feed', { method: 'POST', body: JSON.stringify(body) });
}

export function updateFeedPost(id: string, body: { body?: string; caption?: string; bannerTitle?: string; images?: string[]; image?: string; blocks?: SocialPost['blocks']; attachments?: SocialPost['attachments']; poll?: SocialPost['poll'] | null; pollMultiple?: boolean; pollShowVoters?: boolean; pollClosesAt?: string | null; audience?: 'team' | 'management'; mood?: string | null; moodAudience?: 'team' | 'management' | 'self'; shareMood?: boolean }) {
  return request<{ post: SocialPost }>(`/api/feed/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
}

function recognitionFeedText(post: SocialPost) {
  const blocks = (post.blocks ?? []).flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n').trim();
  return (post.caption || blocks || post.body || '').trim();
}

export async function findRecognitionFeedId(item: { id: string; feedId?: string; to: string; from: string; quote?: string; caption?: string }) {
  const feed = await loadFeed();
  const known = [item.feedId, item.id].filter((id): id is string => Boolean(id));
  for (const id of known) {
    if (feed.posts.some((post) => post.id === id && post.kind === 'recognition')) return id;
  }
  const previous = (item.caption || item.quote || '').trim();
  const samePeople = feed.posts.filter((post) => post.kind === 'recognition'
    && foldTeam(post.recognizedName || '') === foldTeam(item.to)
    && foldTeam(post.recognizedBy || post.author || '') === foldTeam(item.from));
  const exact = samePeople.find((post) => recognitionFeedText(post) === previous);
  if (exact) return exact.id;
  if (samePeople.length === 1) return samePeople[0].id;
  return '';
}

export function refreshMuralFeed() {
  window.dispatchEvent(new Event('unica-feed-refresh'));
}

export function likeFeedPost(id: string, kind: 'like' | 'love') {
  return request<{ post: SocialPost }>(`/api/feed/${id}/like`, { method: 'POST', body: JSON.stringify({ kind }) });
}

export function voteFeedPost(id: string, optionId: string) {
  return request<{ post: SocialPost }>(`/api/feed/${id}/vote`, { method: 'POST', body: JSON.stringify({ optionId }) }).then((result) => {
    rememberVote(result.post);
    return result;
  });
}

export function saveFeedPost(id: string) {
  return request<{ post: SocialPost; saved: string[] }>(`/api/feed/${id}/save`, { method: 'POST' });
}

export function shareFeedPost(id: string) {
  return request<{ post: SocialPost }>(`/api/feed/${id}/share`, { method: 'POST' });
}

export function commentFeedPost(id: string, body: string, media?: SocialPost['comments'][number]['media'], replyTo?: string, blocks?: SocialPost['comments'][number]['blocks']) {
  return request<{ post: SocialPost }>(`/api/feed/${id}/comments`, { method: 'POST', body: JSON.stringify({ body, media, replyTo, blocks }) });
}

export function likeFeedComment(postId: string, commentId: string) {
  return request<{ post: SocialPost }>(`/api/feed/${postId}/comments/${commentId}/like`, { method: 'POST' });
}

export function deleteFeedComment(postId: string, commentId: string) {
  return request<{ post: SocialPost }>(`/api/feed/${postId}/comments/${commentId}`, { method: 'DELETE' });
}

export function deleteFeedPost(id: string) {
  return request<{ ok: boolean }>(`/api/feed/${id}`, { method: 'DELETE' });
}

export function republishPost(id: string, note: string) {
  return request<{ repost: Repost }>(`/api/feed/${id}/repost`, { method: 'POST', body: JSON.stringify({ note }) });
}

export function cancelRepost(id: string) {
  return request<{ ok: boolean }>(`/api/reposts/${id}`, { method: 'DELETE' });
}
