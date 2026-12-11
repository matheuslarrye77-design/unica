import { AudioLines, FileText, ImagePlus, ListChecks, Loader2, Lock, Mic, Plus, Send, Smile, Users, Video, X } from 'lucide-react';
import { type ChangeEvent, type ClipboardEvent, type DragEvent, type FC, type FormEvent, type KeyboardEvent, type MouseEvent, type ReactElement, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { Emoji, EmojiText } from '@/components/Emoji';
import { MOODS } from '@/components/shell/TeamMood';
import { uploadMedia } from '@/lib/feed';
import { actor } from '@/lib/session';
import { AudioTrim } from './AudioTrim';
import { WaveAudio } from './WaveAudio';
import { ComposerExtras } from './ComposerExtras';
import { ImageAdjust } from './ImageAdjust';
import type { Attachment, PollOption, PostBlock, SocialPost } from './types';

const VIDEO_MAX = 200 * 1024 * 1024;
const DOC_MAX = 40 * 1024 * 1024;
const AUDIO_MAX = 80 * 1024 * 1024;

type CaretRim = 'left' | 'right' | 'top' | 'bottom';

type DraftBlock =
  | { id: string; type: 'text'; text: string }
  | { id: string; type: 'image'; url: string; display?: 'sticker' | 'gif'; frame?: 'sm' | 'md' | 'lg' }
  | { id: string; type: 'video' | 'audio' | 'document'; url: string; name: string; start?: number; duration?: number }
  | { id: string; type: 'poll' };

export type JournalShare = { id: string; title: string; summary: string; href: string; cover?: string };

export type NewPostDraft = {
  body: string;
  images?: string[];
  blocks?: PostBlock[];
  attachment?: Attachment;
  attachments?: Attachment[];
  poll?: PollOption[] | null;
  pollMultiple?: boolean;
  pollShowVoters?: boolean;
  pollClosesAt?: string | null;
  audience?: 'team' | 'management';
  mood?: string | null;
  moodAudience?: 'team' | 'management' | 'self';
  shareMood?: boolean;
  kind?: 'announcement';
  bannerTitle?: string;
  journalHref?: string;
  nonce?: string;
};

function dateField(iso?: string) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function legacyBlocks(post: SocialPost): PostBlock[] {
  const blocks: PostBlock[] = [];
  if (post.body && post.kind !== 'poll') blocks.push({ type: 'text', text: post.body });
  const images = post.images?.length ? post.images : post.image ? [post.image] : [];
  images.forEach((url) => blocks.push({ type: 'image', url }));
  const files = post.attachments?.length ? post.attachments : post.attachment ? [post.attachment] : [];
  files.forEach((file) => {
    if (!file.url) return;
    blocks.push({ type: file.type, url: file.url, name: file.name, start: file.start, duration: file.duration });
  });
  if (post.poll?.length) blocks.push({ type: 'poll' });
  return blocks;
}

function blocksFromPost(post: SocialPost): DraftBlock[] {
  const source = post.blocks?.length ? post.blocks : legacyBlocks(post);
  const draft: DraftBlock[] = source.map((block, index) => {
    const id = `${block.type}-${index}`;
    if (block.type === 'text') return { id, type: 'text', text: block.text };
    if (block.type === 'image') return { id, type: 'image', url: block.url, display: block.display, frame: block.frame };
    if (block.type === 'poll') return { id, type: 'poll' };
    return { id, type: block.type, url: block.url, name: block.name, start: block.start, duration: block.duration };
  });
  if (!draft.some((block) => block.type === 'text')) draft.unshift({ id: 'texto', type: 'text', text: '' });
  if (draft[draft.length - 1]?.type !== 'text') draft.push({ id: 'texto-fim', type: 'text', text: '' });
  return draft;
}

function readRevision(post?: SocialPost) {
  if (!post) return null;
  const blocks = blocksFromPost(post);
  const pollOpen = Boolean(post.poll?.length);
  const focus = [...blocks].reverse().find((block) => block.type === 'text')?.id ?? 'texto';
  return {
    blocks,
    focus,
    pollOpen,
    question: pollOpen ? post.body : '',
    options: post.poll?.map((item) => item.label).filter(Boolean) ?? ['', ''],
    multiple: Boolean(post.pollMultiple),
    showVoters: Boolean(post.pollShowVoters),
    closes: dateField(post.pollClosesAt),
    audience: post.audience === 'management' ? 'management' as const : 'team' as const,
    moodId: MOODS.find((item) => item.emoji === post.mood)?.id ?? null,
    moodAudience: post.moodAudience ?? 'team' as const,
    shareMood: post.shareMood !== false,
  };
}

function clipboardFile(data: DataTransfer | null) {
  if (!data) return null;
  const direct = [...data.files].find((file) => file.type.startsWith('image/') || file.type.startsWith('video/'));
  if (direct) return direct;
  for (const item of data.items) {
    if (item.kind === 'file' && (item.type.startsWith('image/') || item.type.startsWith('video/'))) return item.getAsFile();
  }
  return null;
}

export const CreatePost: FC<{ onPublish: (draft: NewPostDraft) => void | Promise<void>; journal?: JournalShare | null; onClearJournal?: () => void; revision?: SocialPost; onCancel?: () => void }> = ({ onPublish, journal, onClearJournal, revision, onCancel }) => {
  const seed = useRef(readRevision(revision)).current;
  const [blocks, setBlocks] = useState<DraftBlock[]>(seed?.blocks ?? [{ id: 'texto', type: 'text', text: '' }]);
  const [editing, setEditing] = useState<File | null>(null);
  const photoQueue = useRef<File[]>([]);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [pollMultiple, setPollMultiple] = useState(seed?.multiple ?? false);
  const [pollShowVoters, setPollShowVoters] = useState(seed?.showVoters ?? false);
  const [pollCloses, setPollCloses] = useState(seed?.closes ?? '');
  const [recording, setRecording] = useState(false);
  const [recordedSeconds, setRecordedSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const live = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const dropped = useRef(false);
  const clock = useRef<number | null>(null);
  useEffect(() => () => {
    const media = recorder.current;
    if (media && media.state !== 'inactive') {
      media.onstop = null;
      media.ondataavailable = null;
      try { media.stop(); } catch { /* a gravação já tinha parado */ }
    }
    live.current?.getTracks().forEach((track) => track.stop());
    if (clock.current) window.clearInterval(clock.current);
  }, []);
  const [progress, setProgress] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [pollOpen, setPollOpen] = useState(seed?.pollOpen ?? false);
  const [pollQuestion, setPollQuestion] = useState(seed?.question ?? '');
  const [pollDraft, setPollDraft] = useState<{ question: string; options: string[]; multiple: boolean; showVoters: boolean; closes: string } | null>(null);
  const [pollTried, setPollTried] = useState(false);
  const [options, setOptions] = useState(seed?.options.length ? seed.options : ['', '']);
  const [over, setOver] = useState(false);
  const [moodId, setMoodId] = useState<string | null>(seed?.moodId ?? null);
  const [menu, setMenu] = useState<'face' | 'lock' | 'add' | null>(null);
  const [faceTab, setFaceTab] = useState<'emoji' | 'mood' | 'gif' | 'sticker'>('emoji');
  const [anchor, setAnchor] = useState<{ top?: number; bottom?: number; left: number; width: number; maxHeight: number } | null>(null);
  const [audience, setAudience] = useState<'team' | 'management'>(seed?.audience ?? 'team');
  const [moodAudience, setMoodAudience] = useState<'team' | 'management' | 'self'>(seed?.moodAudience ?? 'team');
  const [shareMood, setShareMood] = useState(seed?.shareMood ?? true);
  const focusId = useRef(seed?.focus ?? 'texto');
  const fields = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const caretFocus = useRef<{ id: string; rim: CaretRim } | null>(null);
  const spot = useRef<{ kind: 'rim'; id: string; rim: CaretRim } | { kind: 'text'; id: string; offset: number; atEnd: boolean } | null>(null);
  const carets = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const photoRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const menuBtn = useRef<HTMLElement | null>(null);
  const videoTickets = useRef(new Set<string>());

  function markSpot() {
    const rim = caretFocus.current;
    if (rim) {
      spot.current = { kind: 'rim', id: rim.id, rim: rim.rim };
      return;
    }
    const id = focusId.current;
    const field = fields.current[id];
    const offset = field?.selectionStart ?? 0;
    spot.current = { kind: 'text', id, offset, atEnd: !field || field.selectionStart === field.value.length };
  }

  function insertPiece(block: DraftBlock) {
    const textId = `texto-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const here = spot.current;
    let focus = focusId.current;
    let placed = false;
    setBlocks((current) => {
      if (block.type === 'image' && current.filter((item) => item.type === 'image').length >= 10) return current;
      if (block.type === 'poll' && current.some((item) => item.type === 'poll')) return current;
      const next = [...current];
      if (here?.kind === 'text') {
        const index = next.findIndex((item) => item.id === here.id && item.type === 'text');
        const host = next[index];
        if (host?.type === 'text') {
          const cut = here.atEnd ? host.text.length : Math.min(here.offset, host.text.length);
          const before = host.text.slice(0, cut);
          const after = host.text.slice(cut);
          const parts: DraftBlock[] = [];
          if (before || next.length === 1) parts.push({ ...host, text: before });
          parts.push(block, { id: textId, type: 'text', text: after });
          next.splice(index, 1, ...parts);
          spot.current = { kind: 'text', id: textId, offset: 0, atEnd: false };
          focus = textId;
          placed = true;
          return next;
        }
      }
      const rim = here?.kind === 'rim' ? here : caretFocus.current;
      const found = rim
        ? next.findIndex((item) => item.id === rim.id)
        : next.findIndex((item) => item.id === focusId.current);
      const index = found >= 0 ? found : next.length - 1;
      const host = next[index];
      const at = rim && found >= 0
        ? (rim.rim === 'left' || rim.rim === 'top' ? index : index + 1)
        : host?.type === 'text' && host.text === '' ? index : index + 1;
      next.splice(at, 0, block);
      const after = next[at + 1];
      if (after?.type === 'text') {
        focus = after.id;
        spot.current = { kind: 'text', id: after.id, offset: 0, atEnd: after.text.length === 0 };
      } else {
        next.splice(at + 1, 0, { id: textId, type: 'text', text: '' });
        focus = textId;
        spot.current = { kind: 'text', id: textId, offset: 0, atEnd: false };
      }
      placed = true;
      return next;
    });
    if (!placed) return;
    caretFocus.current = null;
    focusId.current = focus;
    focusText(focus, 0);
  }

  function placeImage(url: string, display?: 'sticker' | 'gif') {
    insertPiece({ id: `imagem-${Date.now()}`, type: 'image', url, display });
  }

  function enqueuePhotos(files: File[]) {
    const photos = files.filter((file) => file.type.startsWith('image/') && file.type !== 'image/gif');
    const gifs = files.filter((file) => file.type === 'image/gif');
    const count = blocks.filter((block) => block.type === 'image').length + photoQueue.current.length + (editing ? 1 : 0);
    if (count + photos.length + gifs.length > 10) {
      toast.error('É possível enviar até 10 fotos.');
      return;
    }
    gifs.forEach((file) => void uploadImage(file, 'gif'));
    if (!photos.length) return;
    if (editing) {
      photoQueue.current.push(...photos);
      return;
    }
    const [first, ...rest] = photos;
    photoQueue.current = rest;
    setEditing(first);
  }

  function readImage(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])].filter((file) => file.type.startsWith('image/'));
    event.target.value = '';
    enqueuePhotos(files);
  }

  async function uploadImage(file: File, display?: 'gif') {
    try {
      setProgress(0);
      const uploaded = await uploadMedia(file, setProgress);
      placeImage(uploaded.url, display);
    } catch {
      toast.error('Não foi possível enviar a foto.');
    } finally {
      setProgress(null);
    }
  }

  function finishPhoto() {
    const next = photoQueue.current.shift() ?? null;
    setEditing(next);
  }

  async function confirmImage(file: File) {
    finishPhoto();
    try {
      setProgress(0);
      const uploaded = await uploadMedia(file, setProgress);
      placeImage(uploaded.url);
    } catch {
      toast.error('Não foi possível enviar a foto.');
    } finally {
      setProgress(null);
    }
  }

  async function uploadAttachment(file: File, type: 'video' | 'document' | 'audio', clip?: { start: number; duration: number }) {
    const limit = type === 'video' ? VIDEO_MAX : type === 'audio' ? AUDIO_MAX : DOC_MAX;
    if (file.size > limit) {
      toast.error(type === 'video' ? 'O vídeo passa de 200 MB.' : type === 'audio' ? 'O áudio passa de 80 MB.' : 'O documento passa de 40 MB.');
      return false;
    }
    try {
      setProgress(0);
      const uploaded = await uploadMedia(file, setProgress);
      insertPiece({ id: `${type}-${Date.now()}`, type, name: type === 'audio' ? 'Áudio' : (uploaded.name || file.name), url: uploaded.url, start: clip?.start, duration: clip?.duration });
      return true;
    } catch {
      toast.error('Não foi possível enviar o arquivo. Tente novamente.');
      return false;
    } finally {
      setProgress(null);
    }
  }

  async function takeVideo(file: File) {
    if (file.size > VIDEO_MAX) {
      toast.error('O vídeo passa de 200 MB.');
      return;
    }
    const ticket = `${file.name}:${file.size}:${file.lastModified}`;
    if (videoTickets.current.has(ticket)) return;
    videoTickets.current.add(ticket);
    const local = URL.createObjectURL(file);
    const videoId = `video-${Date.now()}`;
    insertPiece({ id: videoId, type: 'video', name: file.name, url: local });
    try {
      setProgress(0);
      const uploaded = await uploadMedia(file, setProgress);
      setBlocks((current) => current.map((item) => item.id === videoId && item.type === 'video' ? { ...item, name: uploaded.name || file.name, url: uploaded.url } : item));
      requestAnimationFrame(() => URL.revokeObjectURL(local));
    } catch {
      URL.revokeObjectURL(local);
      setBlocks((current) => withoutPiece(current, videoId));
      toast.error('Não foi possível enviar o arquivo. Tente novamente.');
    } finally {
      videoTickets.current.delete(ticket);
      setProgress(null);
    }
  }

  function readVideo(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    files.forEach((file) => takeVideo(file));
  }

  function takeAudio(file: File) {
    if (file.size > AUDIO_MAX) {
      toast.error('O áudio passa de 80 MB.');
      return;
    }
    setAudioFile(file);
  }

  function readAudio(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    files.forEach((file) => takeAudio(file));
  }

  function fileKind(file: File) {
    if (file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(file.name)) return 'image';
    if (file.type.startsWith('video/') || /\.(mp4|m4v|mov|webm|mkv|3gp|avi|mpeg|mpg)$/i.test(file.name)) return 'video';
    if (file.type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|aac)$/i.test(file.name)) return 'audio';
    return 'document';
  }

  function receiveFiles(files: File[]) {
    const images = files.filter((file) => fileKind(file) === 'image');
    if (images.length > 0) enqueuePhotos(images);
    files.filter((file) => fileKind(file) === 'video').forEach((file) => takeVideo(file));
    files.filter((file) => fileKind(file) === 'audio').forEach((file) => takeAudio(file));
    files.filter((file) => fileKind(file) === 'document').forEach((file) => { void uploadAttachment(file, 'document'); });
  }

  function onDropFiles(event: DragEvent<HTMLFormElement>) {
    event.preventDefault();
    setOver(false);
    markSpot();
    receiveFiles([...event.dataTransfer.files]);
  }

  function readFile(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    const images = files.filter((file) => file.type.startsWith('image/'));
    if (images.length) enqueuePhotos(images);
    files.filter((file) => !file.type.startsWith('image/')).forEach((file) => { void uploadAttachment(file, 'document'); });
  }

  function stopClock() {
    if (clock.current) window.clearInterval(clock.current);
    clock.current = null;
  }

  function discardRecording() {
    dropped.current = true;
    if (recorder.current && recorder.current.state === 'recording') recorder.current.stop();
  }

  async function toggleRecord() {
    if (recorder.current && recorder.current.state === 'recording') {
      dropped.current = false;
      recorder.current.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error('Este navegador não grava áudio.');
      return;
    }
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      live.current = stream;
      const mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const media = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      media.ondataavailable = (event) => { if (event.data.size > 0) chunks.current.push(event.data); };
      media.onstop = () => {
        stream?.getTracks().forEach((track) => track.stop());
        live.current = null;
        stopClock();
        setRecording(false);
        recorder.current = null;
        const cancel = dropped.current;
        dropped.current = false;
        const blob = new Blob(chunks.current, { type: media.mimeType || 'audio/webm' });
        if (cancel || blob.size < 1) return;
        takeAudio(new File([blob], 'gravacao.webm', { type: blob.type || 'audio/webm' }));
      };
      recorder.current = media;
      dropped.current = false;
      setRecordedSeconds(0);
      stopClock();
      clock.current = window.setInterval(() => setRecordedSeconds((value) => value + 1), 1000);
      media.start();
      setRecording(true);
    } catch {
      stopClock();
      stream?.getTracks().forEach((track) => track.stop());
      live.current = null;
      setRecording(false);
      recorder.current = null;
      toast.error('Não foi possível usar o microfone.');
    }
  }

  function pasteMedia(event: ClipboardEvent<HTMLTextAreaElement>) {
    const file = clipboardFile(event.clipboardData);
    if (!file) return;
    event.preventDefault();
    const field = event.currentTarget;
    spot.current = { kind: 'text', id: focusId.current, offset: field.selectionStart, atEnd: field.selectionStart === field.value.length };
    if (file.type.startsWith('video/')) {
      void takeVideo(file);
      return;
    }
    if (file.type === 'image/gif') {
      void uploadImage(file, 'gif');
      return;
    }
    enqueuePhotos([file]);
  }

  async function publish(event: FormEvent) {
    event.preventDefault();
    if (event.target !== event.currentTarget || sending) return;
    const content: PostBlock[] = [];
    const files: Attachment[] = [];
    for (const block of blocks) {
      if (block.type === 'image') content.push({ type: 'image', url: block.url, ...(block.display ? { display: block.display } : {}), ...(block.frame ? { frame: block.frame } : {}) });
      else if (block.type === 'video' || block.type === 'audio' || block.type === 'document') {
        if (block.url.startsWith('blob:')) {
          toast.error('Ainda estamos enviando um arquivo.');
          return;
        }
        content.push({ type: block.type, url: block.url, name: block.name, ...(block.start !== undefined ? { start: block.start, duration: block.duration } : {}) });
        files.push({ type: block.type, name: block.name, url: block.url, start: block.start, duration: block.duration });
      } else if (block.type === 'poll') content.push({ type: 'poll' });
      else if (block.type === 'text' && block.text.trim()) content.push({ type: 'text', text: block.text.replace(/^[ \t]+|[ \t]+$/g, '') });
      else if (block.type === 'text' && block.text.includes('\n')) content.push({ type: 'text', text: block.text });
    }
    const composed = content.flatMap((block) => block.type === 'text' ? [block.text] : []).join('\n\n');
    const question = pollQuestion.trim();
    const body = pollOpen && question ? question : composed;
    const images = content.flatMap((block) => block.type === 'image' ? [block.url] : []);
    const labels = pollOpen ? options.map((label) => label.trim()).filter(Boolean) : [];
    const poll = labels.map((label, index) => ({ id: `opt-${index}`, label, votes: 0 }));
    if (pollOpen && new Set(labels.map((label) => label.toLowerCase())).size !== labels.length) {
      toast.error('As opções da enquete não podem se repetir.');
      return;
    }
    const hasMedia = images.length > 0 || files.length > 0 || Boolean(journal);
    if ((!body && !hasMedia) || (pollOpen && labels.length < 2)) return;
    setSending(true);
    try {
      const feeling = MOODS.find((item) => item.id === moodId);
      await onPublish({
        body,
        images,
        blocks: content,
        attachment: files[0],
        attachments: files,
        poll: pollOpen ? poll : revision ? null : undefined,
        pollMultiple: pollOpen ? pollMultiple : undefined,
        pollShowVoters: pollOpen ? pollShowVoters : undefined,
        pollClosesAt: pollOpen && pollCloses ? new Date(pollCloses).toISOString() : revision ? null : undefined,
        audience,
        mood: feeling?.emoji ?? (revision ? null : undefined),
        moodAudience: feeling ? moodAudience : undefined,
        shareMood: Boolean(feeling) && shareMood,
        kind: journal ? 'announcement' : undefined,
        bannerTitle: journal?.title,
        journalHref: journal?.href,
        nonce: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      });
      if (!revision) {
      setBlocks([{ id: 'texto', type: 'text', text: '' }]);
      focusId.current = 'texto';
      blocks.forEach((item) => { if ((item.type === 'video' || item.type === 'audio') && item.url.startsWith('blob:')) URL.revokeObjectURL(item.url); });
      setPollOpen(false);
      setPollQuestion('');
      setPollDraft(null);
      setPollMultiple(false);
      setPollCloses('');
      setOptions(['', '']);
      setMoodId(null);
      setMenu(null);
      setAudience('team');
      setMoodAudience('team');
      setShareMood(true);
      onClearJournal?.();
      }
    } catch {
      /* o mural já mostra o erro */
    } finally {
      setSending(false);
      setProgress(null);
    }
  }

  function insertEmoji(emoji: string) {
    const rim = caretFocus.current;
    if (rim) {
      writeAt(rim.id, rim.rim, emoji);
      return;
    }
    const id = focusId.current;
    const field = fields.current[id];
    setBlocks((current) => current.map((block) => {
      if (block.type !== 'text' || block.id !== id) return block;
      const start = field?.selectionStart ?? block.text.length;
      const end = field?.selectionEnd ?? block.text.length;
      return { ...block, text: block.text.slice(0, start) + emoji + block.text.slice(end) };
    }));
  }

  function onBlockKey(event: KeyboardEvent<HTMLTextAreaElement>, index: number) {
    const field = event.currentTarget;
    const atStart = field.selectionStart === 0 && field.selectionEnd === 0;
    const atEnd = field.selectionStart === field.value.length && field.selectionEnd === field.value.length;
    if (event.key === 'ArrowLeft' && atStart) {
      const previous = blocks[index - 1];
      if (previous && previous.type !== 'text') {
        event.preventDefault();
        focusCaret(previous.id, endRim(previous));
        return;
      }
    }
    if (event.key === 'ArrowRight' && atEnd) {
      const next = blocks[index + 1];
      if (next && next.type !== 'text') {
        event.preventDefault();
        focusCaret(next.id, startRim(next));
        return;
      }
    }
    if ((event.key === 'Backspace' || event.key === 'Delete') && atStart) {
      const previous = blocks[index - 1];
      if (previous && previous.type !== 'text') {
        event.preventDefault();
        const earlier = blocks[index - 2];
        removeBlock(previous.id);
        if (earlier?.type === 'text') requestAnimationFrame(() => fields.current[earlier.id]?.focus());
        return;
      }
    }
    if (event.key === 'Delete' && atEnd) {
      const next = blocks[index + 1];
      if (next && next.type !== 'text') {
        event.preventDefault();
        removeBlock(next.id);
      }
    }
  }

  function spareLead(index: number) {
    const block = blocks[index];
    return block?.type === 'text' && index === 0 && block.text === '' && blocks.some((item) => item.type !== 'text') && blocks.some((item, itemIndex) => itemIndex > 0 && item.type === 'text');
  }

  function withoutPiece(current: DraftBlock[], id: string) {
    const next: DraftBlock[] = [];
    for (const block of current) {
      if (block.id === id) continue;
      const copy = { ...block };
      const previous = next[next.length - 1];
      if (copy.type === 'text' && previous?.type === 'text') {
        previous.text = [previous.text, copy.text].filter((part) => part !== '').join('\n');
        continue;
      }
      next.push(copy);
    }
    if (!next.some((block) => block.type === 'text')) next.unshift({ id: 'texto', type: 'text', text: '' });
    return next;
  }

  function removeBlock(id: string) {
    const target = blocks.find((block) => block.id === id);
    if (target?.type === 'poll') {
      setPollOpen(false);
      setPollQuestion('');
      setPollMultiple(false);
      setPollShowVoters(false);
      setPollCloses('');
      setOptions(['', '']);
    }
    if (target && (target.type === 'video' || target.type === 'audio') && target.url.startsWith('blob:')) URL.revokeObjectURL(target.url);
    setBlocks((current) => withoutPiece(current, id));
  }

  function focusText(id: string, at: number | 'end') {
    caretFocus.current = null;
    focusId.current = id;
    window.setTimeout(() => {
      const field = fields.current[id];
      if (!field) return;
      field.focus();
      const pos = at === 'end' ? field.value.length : Math.min(at, field.value.length);
      field.setSelectionRange(pos, pos);
    }, 0);
  }

  function focusCaret(id: string, rim: CaretRim) {
    const run = () => {
      if (caretFocus.current?.id !== id || caretFocus.current.rim !== rim) return;
      const field = carets.current[`${id}:${rim}`];
      if (!field) return;
      Object.values(carets.current).forEach((node) => { if (node && node !== field) node.style.backgroundColor = 'transparent'; });
      field.focus();
      field.style.backgroundColor = '#1f1b2e';
    };
    caretFocus.current = { id, rim };
    run();
    requestAnimationFrame(run);
  }

  function startRim(block: DraftBlock): CaretRim {
    return block.type === 'image' && block.display ? 'left' : 'top';
  }

  function endRim(block: DraftBlock): CaretRim {
    return block.type === 'image' && block.display ? 'right' : 'bottom';
  }

  function beforeRim(rim: CaretRim) {
    return rim === 'left' || rim === 'top';
  }

  function breakBefore(id: string) {
    const textId = `texto-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    let focus = textId;
    setBlocks((current) => {
      const index = current.findIndex((item) => item.id === id);
      if (index < 0) return current;
      const previous = current[index - 1];
      if (previous?.type === 'text') {
        focus = previous.id;
        const next = [...current];
        next[index - 1] = { ...previous, text: `${previous.text}\n` };
        return next;
      }
      const next = [...current];
      next.splice(index, 0, { id: textId, type: 'text', text: '\n' });
      return next;
    });
    focusText(focus, 'end');
  }

  function breakAfter(id: string) {
    const textId = `texto-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    let focus = textId;
    setBlocks((current) => {
      const index = current.findIndex((item) => item.id === id);
      if (index < 0) return current;
      const following = current[index + 1];
      if (following?.type === 'text') {
        focus = following.id;
        const next = [...current];
        next[index + 1] = { ...following, text: `\n${following.text}` };
        return next;
      }
      const next = [...current];
      next.splice(index + 1, 0, { id: textId, type: 'text', text: '\n' });
      return next;
    });
    focusText(focus, 1);
  }

  function writeAt(id: string, rim: CaretRim, text: string) {
    const textId = `texto-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const before = beforeRim(rim);
    let focus = textId;
    let pos = text.length;
    setBlocks((current) => {
      const index = current.findIndex((item) => item.id === id);
      if (index < 0) return current;
      if (before) {
        const previous = current[index - 1];
        if (previous?.type === 'text') {
          focus = previous.id;
          pos = previous.text.length + text.length;
          const next = [...current];
          next[index - 1] = { ...previous, text: previous.text + text };
          return next;
        }
        const next = [...current];
        next.splice(index, 0, { id: textId, type: 'text', text });
        return next;
      }
      const following = current[index + 1];
      if (following?.type === 'text') {
        focus = following.id;
        pos = text.length;
        const next = [...current];
        next[index + 1] = { ...following, text: text + following.text };
        return next;
      }
      const next = [...current];
      next.splice(index + 1, 0, { id: textId, type: 'text', text });
      return next;
    });
    focusText(focus, pos);
  }

  function onCaretKey(event: KeyboardEvent<HTMLTextAreaElement>, id: string, rim: CaretRim) {
    const index = blocks.findIndex((item) => item.id === id);
    if (index < 0) return;
    const block = blocks[index];
    if (event.key === 'Enter') {
      event.preventDefault();
      if (beforeRim(rim)) breakBefore(id);
      else breakAfter(id);
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (beforeRim(rim)) focusCaret(id, endRim(block));
      else {
        const next = blocks[index + 1];
        if (next?.type === 'text') focusText(next.id, 0);
        else if (next) focusCaret(next.id, startRim(next));
      }
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (!beforeRim(rim)) focusCaret(id, startRim(block));
      else {
        const previous = blocks[index - 1];
        if (previous?.type === 'text') focusText(previous.id, 'end');
        else if (previous) focusCaret(previous.id, endRim(previous));
      }
      return;
    }
    if (event.key === 'Backspace') {
      event.preventDefault();
      if (!beforeRim(rim)) {
        const previous = blocks[index - 1];
        const next = blocks[index + 1];
        removeBlock(id);
        window.setTimeout(() => {
          if (previous?.type === 'text') focusText(previous.id, 'end');
          else if (previous) focusCaret(previous.id, endRim(previous));
          else if (next?.type === 'text') focusText(next.id, 0);
          else if (next) focusCaret(next.id, startRim(next));
        }, 0);
      } else {
        const previous = blocks[index - 1];
        if (previous?.type === 'text') {
          const text = previous.text.slice(0, -1);
          setBlocks((current) => current.map((item) => item.id === previous.id && item.type === 'text' ? { ...item, text } : item));
          focusText(previous.id, text.length);
        } else if (previous) {
          removeBlock(previous.id);
          window.setTimeout(() => focusCaret(id, rim), 0);
        }
      }
      return;
    }
    if (event.key === 'Delete') {
      event.preventDefault();
      if (beforeRim(rim)) {
        const previous = blocks[index - 1];
        const next = blocks[index + 1];
        removeBlock(id);
        window.setTimeout(() => {
          if (next?.type === 'text') focusText(next.id, 0);
          else if (next) focusCaret(next.id, startRim(next));
          else if (previous?.type === 'text') focusText(previous.id, 'end');
          else if (previous) focusCaret(previous.id, endRim(previous));
        }, 0);
      } else {
        const next = blocks[index + 1];
        if (next?.type === 'text') {
          const text = next.text.slice(1);
          setBlocks((current) => current.map((item) => item.id === next.id && item.type === 'text' ? { ...item, text } : item));
          focusText(next.id, 0);
        } else if (next) {
          removeBlock(next.id);
          window.setTimeout(() => focusCaret(id, rim), 0);
        }
      }
      return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      writeAt(id, rim, event.key);
    }
  }

  function onCaretPaste(event: ClipboardEvent<HTMLTextAreaElement>, id: string, rim: CaretRim) {
    if (clipboardFile(event.clipboardData)) {
      caretFocus.current = { id, rim };
      pasteMedia(event);
      return;
    }
    const text = event.clipboardData.getData('text').replace(/\r\n/g, '\n');
    if (!text) return;
    event.preventDefault();
    writeAt(id, rim, text);
  }

  function edgeRims(id: string) {
    const hit: Record<CaretRim, string> = {
      left: 'inset-y-3 -left-1 w-4',
      right: 'inset-y-3 -right-1 w-4',
      top: 'inset-x-3 -top-0.5 h-3',
      bottom: 'inset-x-3 -bottom-0.5 h-3',
    };
    const bar: Record<CaretRim, string> = {
      left: 'left-0 top-1/2 h-[22px] w-[1.5px] -translate-y-1/2',
      right: 'right-0 top-1/2 h-[22px] w-[1.5px] -translate-y-1/2',
      top: 'left-0 top-0 h-[22px] w-[1.5px]',
      bottom: 'bottom-0 left-0 h-[22px] w-[1.5px]',
    };
    const label: Record<CaretRim, string> = {
      left: 'Cursor no início',
      right: 'Cursor no final',
      top: 'Cursor no início',
      bottom: 'Cursor no final',
    };
    return (['left', 'right', 'top', 'bottom'] as const).map((rim) => (
      <span key={rim}>
        <button
          type="button"
          tabIndex={-1}
          aria-label={label[rim]}
          onMouseDown={(event) => {
            event.preventDefault();
            focusCaret(id, rim);
          }}
          className={`absolute z-10 cursor-text ${hit[rim]}`}
        />
        <textarea
          ref={(node) => { carets.current[`${id}:${rim}`] = node; }}
          tabIndex={-1}
          aria-label={label[rim]}
          value=""
          rows={1}
          onFocus={(event) => {
            caretFocus.current = { id, rim };
            event.currentTarget.style.backgroundColor = '#1f1b2e';
          }}
          onBlur={(event) => { event.currentTarget.style.backgroundColor = 'transparent'; }}
          onChange={() => undefined}
          onPaste={(event) => onCaretPaste(event, id, rim)}
          onKeyDown={(event) => onCaretKey(event, id, rim)}
          className={`pointer-events-none absolute z-[11] resize-none overflow-hidden border-0 bg-transparent p-0 text-transparent outline-none caret-transparent ${bar[rim]}`}
        />
      </span>
    ));
  }

  const textReady = blocks.some((block) => block.type === 'text' && block.text.trim());
  const mediaReady = blocks.some((block) => block.type !== 'text');
  const pollReady = pollOpen && pollQuestion.trim().length > 0 && options.filter((item) => item.trim()).length >= 2;
  const ready = !sending && progress === null && (textReady || mediaReady || Boolean(journal) || pollReady) && (!pollOpen || pollReady);

  function openPoll() {
    setMenu(null);
    setPollTried(false);
    setPollDraft({
      question: pollQuestion,
      options: options.length >= 2 ? [...options] : ['', ''],
      multiple: pollMultiple,
      showVoters: pollShowVoters,
      closes: pollCloses,
    });
  }

  function clearPoll() {
    setPollOpen(false);
    setPollQuestion('');
    setPollMultiple(false);
    setPollShowVoters(false);
    setPollCloses('');
    setOptions(['', '']);
    setBlocks((current) => current.filter((block) => block.type !== 'poll'));
  }

  function savePoll(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (!pollDraft) return;
    const question = pollDraft.question.trim();
    const values = pollDraft.options.map((item) => item.trim());
    const repeated = values.every(Boolean) && new Set(values.map((item) => item.toLowerCase())).size !== values.length;
    if (!question || values.some((item) => !item) || repeated) {
      setPollTried(true);
      if (repeated) toast.error('As opções da enquete não podem se repetir.');
      return;
    }
    setPollQuestion(question);
    setOptions(values);
    setPollMultiple(pollDraft.multiple);
    setPollShowVoters(pollDraft.showVoters);
    setPollCloses(pollDraft.closes);
    setPollOpen(true);
    setPollDraft(null);
    if (!blocks.some((block) => block.type === 'poll')) insertPiece({ id: `enquete-${Date.now()}`, type: 'poll' });
  }
  const user = actor();
  const feeling = MOODS.find((item) => item.id === moodId);
  const moodLabel = moodAudience === 'self' ? 'Somente eu' : moodAudience === 'management' ? 'Somente a gestão' : 'Público';

  useEffect(() => {
    if (!menu) return;
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') setMenu(null);
    }
    function onPointer(event: PointerEvent) {
      const target = event.target instanceof Element ? event.target : event.target instanceof Node ? event.target.parentElement : null;
      if (target?.closest('[data-composer-menu], [data-composer-tool]')) return;
      if (document.activeElement instanceof HTMLElement && document.activeElement.closest('[data-composer-tool]')) document.activeElement.blur();
      setMenu(null);
    }
    function onScroll(event: Event) {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-composer-menu]')) return;
      setMenu(null);
    }
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [menu]);

  useEffect(() => {
    if (!pollDraft) return;
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') setPollDraft(null);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pollDraft]);

  function breakField(block: Extract<DraftBlock, { type: 'text' }>, index: number) {
    const breaks = block.text.match(/\n/g)?.length ?? 0;
    const blanks = Math.max(0, breaks - 1);
    const last = index === blocks.length - 1;
    const height = blanks * 22 + (last ? 22 : 14);
    return (
      <div key={block.id} data-text-field={block.id} className="relative w-full" style={{ height }}>
        <textarea
          ref={(node) => { fields.current[block.id] = node; }}
          aria-label="Publicação"
          value={block.text}
          rows={1}
          onFocus={() => { focusId.current = block.id; caretFocus.current = null; }}
          onPaste={pasteMedia}
          onKeyDown={(event) => onBlockKey(event, index)}
          onChange={(event) => {
            const value = event.target.value;
            setBlocks((current) => current.map((item) => item.id === block.id && item.type === 'text' ? { ...item, text: value } : item));
          }}
          className="absolute inset-0 h-full w-full resize-none bg-transparent text-[14.5px] leading-[22px] text-transparent caret-[#1f1b2e] outline-none [-webkit-text-fill-color:transparent]"
        />
      </div>
    );
  }

  function textField(block: Extract<DraftBlock, { type: 'text' }>, index: number, compact: boolean | 'tail') {
    return (
      <div key={block.id} data-text-field={block.id} className={compact === 'tail' ? 'relative min-h-9 min-w-[8rem] flex-1' : compact ? 'relative h-8 w-4 shrink-0' : 'relative min-h-9 w-full text-left'}>
        {compact === true ? null : (
          <div aria-hidden className="pointer-events-none max-h-[180px] overflow-y-auto whitespace-pre-wrap break-words text-left text-[14.5px] leading-normal [scrollbar-width:none]">
            {block.text ? <EmojiText text={block.text} className="h-[1.1em] w-[1.1em]" /> : <span className="block text-left text-[#b4b0c6]">{index === 0 && !blocks.some((item) => item.type !== 'text' || item.text) ? (journal ? 'Escreva uma legenda se quiser...' : 'Compartilhe algo com a equipe...') : ''}</span>}
            {block.text.endsWith('\n') ? <br /> : null}
          </div>
        )}
        <textarea
          ref={(node) => { fields.current[block.id] = node; }}
          id={index === blocks.findIndex((_, itemIndex) => !spareLead(itemIndex) && blocks[itemIndex]?.type === 'text') ? 'novo-post' : undefined}
          aria-label={compact === true ? 'Quebra de linha' : 'Publicação'}
          value={block.text}
          rows={1}
          onFocus={() => { focusId.current = block.id; caretFocus.current = null; }}
          onPaste={pasteMedia}
          onKeyDown={(event) => onBlockKey(event, index)}
          onScroll={(event) => {
            const mirror = event.currentTarget.previousElementSibling;
            if (mirror instanceof HTMLElement) mirror.scrollTop = event.currentTarget.scrollTop;
          }}
          onChange={(event) => {
            const value = event.target.value;
            setBlocks((current) => current.map((item) => item.id === block.id && item.type === 'text' ? { ...item, text: value } : item));
          }}
          className="absolute inset-0 h-full w-full resize-none overflow-y-auto bg-transparent text-left text-[14.5px] leading-normal text-transparent caret-[#1f1b2e] outline-none [-webkit-text-fill-color:transparent]"
        />
      </div>
    );
  }

  function imageChip(block: Extract<DraftBlock, { type: 'image' }>, inline: boolean) {
    return (
      <div key={block.id} className={inline ? 'relative h-24 w-24 shrink-0' : 'relative w-full'}>
        {edgeRims(block.id)}
        <img src={block.url} alt={block.display === 'sticker' ? 'Figurinha' : block.display === 'gif' ? 'GIF' : ''} className={inline ? 'block h-24 w-24 rounded-xl bg-[#F5F1FF] object-contain' : 'block h-auto w-full rounded-xl'} />
        <button type="button" onClick={() => removeBlock(block.id)} className="absolute right-1 top-1 z-20 rounded-full bg-background/90 p-1" aria-label={block.display === 'gif' ? 'Remover GIF' : block.display === 'sticker' ? 'Remover figurinha' : 'Remover foto'}>
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  function fileChip(block: Extract<DraftBlock, { type: 'video' | 'audio' | 'document' }>) {
    return (
      <div key={block.id} className="relative">
        {edgeRims(block.id)}
        {block.type === 'video' ? (
          <div className="relative overflow-hidden rounded-xl bg-black">
            <video src={block.url} controls preload="metadata" playsInline className="block h-auto max-h-[420px] w-full object-contain" />
            <button type="button" onClick={() => removeBlock(block.id)} className="absolute right-2 top-2 z-20 rounded-full bg-background/90 p-1" aria-label="Remover vídeo"><X className="h-4 w-4" /></button>
          </div>
        ) : null}
        {block.type === 'audio' ? (
          <WaveAudio url={block.url} start={block.start} duration={block.duration} onRemove={() => removeBlock(block.id)} />
        ) : null}
        {block.type === 'document' ? (
          <div className="flex items-center justify-between rounded-xl border border-border bg-white px-3 py-2 text-sm">
            <span className="flex items-center gap-2"><FileText className="h-4 w-4 text-primary" />{block.name}</span>
            <button type="button" onClick={() => removeBlock(block.id)} aria-label="Remover documento" className="relative z-20"><X className="h-4 w-4" /></button>
          </div>
        ) : null}
      </div>
    );
  }

  function pollChip(id: string) {
    return (
      <div key={id} className="relative">
        <span className="relative inline-flex max-w-[280px] items-center gap-2.5 rounded-[18px] bg-white py-2 pr-9 pl-2 text-[12.5px] font-semibold text-[#4a4560] shadow-[4px_4px_10px_#d8d2ee,-3px_-3px_8px_#fff,0_0_0_1px_#e8e4f4]">
          {edgeRims(id)}
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[13px] bg-[#f6f3ff] text-[#6644e0]"><ListChecks className="h-5 w-5" /></span>
          <button type="button" onClick={openPoll} className="min-w-0 text-left">
            <span className="block max-w-[170px] truncate">{pollQuestion}</span>
            <small className="block text-[11px] font-medium text-[#8a85a0]">Enquete · {options.length} opções</small>
          </button>
          <button type="button" aria-label="Remover enquete" onClick={clearPoll} className="absolute top-1/2 right-2 z-20 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full text-[#8a85a0] hover:bg-[#fff1f1] hover:text-[#e5484d]">×</button>
        </span>
      </div>
    );
  }

  function composerPieces() {
    const pieces: ReactElement[] = [];
    let row: DraftBlock[] = [];
    const flush = () => {
      if (!row.length) return;
      const items = row;
      row = [];
      pieces.push(
        <div key={items.map((item) => item.id).join('-')} className="flex w-full flex-wrap items-end gap-2">
          {items.map((item) => {
            if (item.type === 'image') return imageChip(item, true);
            if (item.type !== 'text') return null;
            const last = items[items.length - 1];
            return textField(item, blocks.findIndex((entry) => entry.id === item.id), last?.id === item.id ? 'tail' : true);
          })}
        </div>,
      );
    };
    blocks.forEach((block, index) => {
      if (spareLead(index)) return;
      if (block.type === 'image' && block.display) {
        row.push(block);
        return;
      }
      if (block.type === 'text' && index > 0 && !block.text.replace(/\n/g, '')) {
        const next = blocks[index + 1];
        if (!block.text.includes('\n') && row.length && next?.type === 'image' && next.display) return;
        flush();
        const last = index === blocks.length - 1;
        if (!last || block.text.includes('\n')) {
          pieces.push(breakField(block, index));
          return;
        }
      }
      flush();
      if (block.type === 'text') pieces.push(textField(block, index, false));
      else if (block.type === 'image') pieces.push(imageChip(block, false));
      else if (block.type === 'poll') pieces.push(pollChip(block.id));
      else pieces.push(fileChip(block));
    });
    flush();
    return <div key="pecas" className="flex flex-col gap-1">{pieces}</div>;
  }

  function placeMenu(next: 'face' | 'lock' | 'add', rect: DOMRect) {
    const width = next === 'face' ? Math.min(360, window.innerWidth - 16) : next === 'lock' ? Math.min(250, window.innerWidth - 16) : Math.min(230, window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const below = window.innerHeight - rect.bottom - 8;
    const above = rect.top - 8;
    const openAbove = below < 320 && above > below;
    const maxHeight = Math.min(360, Math.max(0, openAbove ? above : below));
    setAnchor({
      top: openAbove ? undefined : rect.bottom + 8,
      bottom: openAbove ? window.innerHeight - rect.top + 8 : undefined,
      left,
      width,
      maxHeight,
    });
  }
  function toggleMenu(next: 'face' | 'lock' | 'add', event: MouseEvent<HTMLButtonElement>) {
    if (menu === next) {
      setMenu(null);
      return;
    }
    menuBtn.current = event.currentTarget;
    placeMenu(next, event.currentTarget.getBoundingClientRect());
    setMenu(next);
  }

  useEffect(() => {
    if (!menu) return;
    function place(event?: Event) {
      if (event?.target instanceof Element && event.target.closest('[data-composer-menu]')) return;
      const node = menuBtn.current;
      if (!node || !menu) return;
      placeMenu(menu, node.getBoundingClientRect());
    }
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [menu]);

  return (
    <form
      onSubmit={publish}
      onDragOver={(event) => {
        if (![...event.dataTransfer.types].includes('Files')) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDropFiles}
      className={revision ? 'relative mt-3' : 'unica-surface relative p-5'}
    >
      <div className={revision ? undefined : 'flex items-start gap-3'}>
        {revision ? null : <img src={user.avatar} alt="" className="mt-1 h-10 w-10 shrink-0 rounded-full bg-muted object-cover" />}
        <div className="min-w-0 flex-1">
          {recording ? (
            <div className="rec-bar" role="status" aria-live="polite">
              <button type="button" className="rec-trash" aria-label="Descartar gravação" onClick={discardRecording}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
              </button>
              <span className="rec-dot" />
              <span className="rec-time">{Math.floor(recordedSeconds / 60)}:{String(recordedSeconds % 60).padStart(2, '0')}</span>
              <div className="rec-wave" aria-hidden>{Array.from({ length: 72 }, (_, index) => <i key={index} style={{ animationDelay: `${(index % 9) * 0.11}s` }} />)}</div>
              <span className="rec-label">Gravando…</span>
            </div>
          ) : null}
          <div
            className={`relative ${recording ? 'hidden' : ''} rounded-[20px] border-[1.5px] bg-[#f6f5fa] px-5 py-[15px] text-left transition-all duration-[180ms] focus-within:border-[#9b82ff] focus-within:bg-white focus-within:shadow-[0_0_0_4px_rgba(124,92,245,.12)] ${over ? 'border-[#9b82ff] bg-white shadow-[0_0_0_4px_rgba(124,92,245,.12)]' : 'border-transparent'}`}
            onMouseDown={(event) => {
              const target = event.target instanceof Element ? event.target : null;
              if (!target || target.closest('button, textarea, input, video, audio, a')) return;
              const zone = target.closest('[data-text-field]');
              if (zone instanceof HTMLElement && zone.dataset.textField) {
                fields.current[zone.dataset.textField]?.focus();
                return;
              }
              const y = event.clientY;
              let best = blocks.find((block) => block.type === 'text');
              let bestDist = Number.POSITIVE_INFINITY;
              for (const block of blocks) {
                if (block.type !== 'text') continue;
                const node = fields.current[block.id];
                if (!node) continue;
                const rect = node.getBoundingClientRect();
                const dist = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0;
                if (dist < bestDist) {
                  bestDist = dist;
                  best = block;
                }
              }
              if (best?.type === 'text') fields.current[best.id]?.focus();
            }}
          >
            {composerPieces()}
            {journal ? (
              <div className="relative mt-2 overflow-hidden rounded-2xl border border-[#E5DDF8] bg-[#F8F6FF]">
                {journal.cover ? <img src={journal.cover} alt="" className="h-28 w-full object-cover" /> : null}
                <div className="p-3">
                  <p className="text-[11px] font-semibold tracking-wide text-[#4600F3]">NOTÍCIA DO JORNAL</p>
                  <p className="mt-0.5 text-[14px] font-semibold text-[#241B33]">{journal.title}</p>
                  {journal.summary ? <p className="mt-1 line-clamp-2 text-[12.5px] text-[#8A7C98]">{journal.summary}</p> : null}
                </div>
                <button type="button" aria-label="Remover notícia" onClick={() => onClearJournal?.()} className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-white/90 text-[#3600C2]">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : null}
          </div>

      {progress !== null ? (
        <div className="mt-3">
          <p className="mb-1 text-xs text-muted-foreground">{progress === 0 ? 'Preparando...' : `Enviando ${Math.round(progress * 100)}%`}</p>
          <div className="h-1 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
        </div>
      ) : null}

      <div className="mt-3.5 flex items-center gap-2.5 px-0.5">
        <input ref={photoRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple className="hidden" onChange={readImage} />
        <input ref={videoRef} type="file" accept="video/*" multiple className="hidden" onChange={readVideo} />
        <input ref={audioRef} type="file" accept="audio/*" multiple className="hidden" onChange={readAudio} />
        <input ref={fileRef} type="file" multiple className="hidden" onChange={readFile} />
        <div className={recording ? 'hidden' : 'contents'}>
        <button type="button" data-composer-tool aria-label={feeling ? `Humor: ${feeling.label}` : 'Emojis, humor, GIFs e figurinhas'} aria-expanded={menu === 'face'} title={feeling ? feeling.label : 'Emojis, humor, GIFs e figurinhas'} onMouseDown={markSpot} onClick={(event) => toggleMenu('face', event)} className={`composer-btn composer-round relative grid h-[42px] w-[42px] shrink-0 place-items-center rounded-full bg-white text-[#6644e0] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff,0_0_0_1px_#e8e4f4] hover:bg-[#f6f3ff] ${menu === 'face' ? 'bg-[#f6f3ff] shadow-[0_0_0_1.5px_#7c5cf5]' : ''}`}>
          <Smile className="h-[19px] w-[19px]" />
          {feeling ? <span className="absolute -bottom-0.5 -right-1 grid h-[18px] w-[18px] place-items-center rounded-full bg-white shadow-[2px_2px_5px_#d8d2ee,0_0_0_1px_#e8e4f4]"><Emoji emoji={feeling.emoji} className="h-3.5 w-3.5" /></span> : null}
        </button>
        <button type="button" data-composer-tool aria-label={audience === 'management' ? 'Só gestão' : 'Todos'} aria-pressed={audience === 'management'} aria-expanded={menu === 'lock'} title={audience === 'management' ? 'Só gestão' : 'Todos'} onClick={(event) => toggleMenu('lock', event)} className={`composer-btn inline-flex h-[42px] shrink-0 items-center gap-2 rounded-full px-4 pl-[13px] text-[13px] font-semibold ${audience === 'management' ? 'bg-[#fff7e8] text-[#8a5a00] shadow-[0_0_0_1.5px_#f2c77a]' : menu === 'lock' ? 'bg-[#f6f3ff] text-[#4f33b8] shadow-[0_0_0_1.5px_#7c5cf5]' : 'bg-white text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff,0_0_0_1px_#e8e4f4] hover:bg-[#f6f3ff] hover:text-[#4f33b8]'}`}>
          {audience === 'management' ? <Lock className="h-[17px] w-[17px] text-[#d98a14]" /> : <Users className="h-[17px] w-[17px] text-[#7c5cf5]" />}
          <span className="max-[560px]:hidden">{audience === 'management' ? 'Só gestão' : 'Todos'}</span>
        </button>
        <button type="button" data-composer-tool aria-label="Adicionar conteúdo" aria-expanded={menu === 'add'} title="Adicionar conteúdo" onMouseDown={markSpot} onClick={(event) => toggleMenu('add', event)} className={`composer-btn composer-round grid h-[42px] w-[42px] shrink-0 place-items-center rounded-full bg-white text-[#6644e0] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff,0_0_0_1px_#e8e4f4] hover:bg-[#f6f3ff] ${menu === 'add' ? 'bg-[#f6f3ff] shadow-[0_0_0_1.5px_#7c5cf5]' : ''}`}>
          <Plus className="h-[19px] w-[19px]" strokeWidth={2.2} />
        </button>
        </div>
        <button type="button" aria-label={recording ? 'Parar gravação' : 'Gravar áudio'} aria-pressed={recording} title={recording ? 'Parar gravação' : 'Gravar áudio'} onMouseDown={() => { if (!recording) markSpot(); }} onClick={() => void toggleRecord()} className={`composer-btn composer-round ml-auto grid h-[46px] w-[46px] shrink-0 place-items-center rounded-full ${recording ? 'bg-[#e5484d] text-white shadow-[0_8px_18px_-8px_rgba(229,72,77,.8)] hover:bg-[#cf3a3f]' : 'bg-white text-[#6644e0] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff,0_0_0_1px_#e8e4f4] hover:bg-[#f6f3ff]'}`}>
          {recording ? <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor" /></svg> : <Mic className="h-[19px] w-[19px]" />}
        </button>
        {onCancel ? <button type="button" onClick={onCancel} className="px-1 text-[13px] font-semibold text-[#6b6682] hover:text-[#4f33b8]">Cancelar</button> : null}
        <button type="submit" aria-label={revision ? 'Salvar' : 'Publicar'} title={revision ? 'Salvar' : 'Publicar'} aria-busy={sending} disabled={!ready || recording} className="composer-btn grid h-[46px] w-[46px] shrink-0 place-items-center rounded-full bg-[#6644e0] text-white shadow-[0_8px_18px_-8px_rgba(102,68,224,.8)] hover:bg-[#4f33b8] disabled:cursor-default disabled:bg-[#d9ccff] disabled:shadow-none">
          {sending ? <Loader2 className="h-[19px] w-[19px] animate-spin" /> : <Send className="h-[19px] w-[19px]" />}
        </button>
      </div>
        </div>
      </div>
      {menu && anchor ? createPortal(
          <div data-composer-menu className={`composer-pop fixed z-[80] flex flex-col rounded-[22px] bg-white p-3 shadow-[14px_14px_30px_#d8d2ee,-8px_-8px_22px_#fff,0_0_0_1px_#e8e4f4] ${menu === 'face' && (faceTab === 'gif' || faceTab === 'emoji') ? 'overflow-hidden' : 'overflow-y-auto overscroll-contain'}`} style={{ top: anchor.top, bottom: anchor.bottom, left: anchor.left, width: anchor.width, maxHeight: anchor.maxHeight, height: menu === 'face' && (faceTab === 'gif' || faceTab === 'emoji') ? anchor.maxHeight : undefined }}>
            {menu === 'face' ? (
              <div className={faceTab === 'gif' || faceTab === 'emoji' ? 'flex min-h-0 flex-1 flex-col' : undefined}>
                <div role="tablist" aria-label="Conteúdo da publicação" className="mb-3 flex shrink-0 gap-1.5">
                  {([['emoji', 'Emojis'], ['mood', 'Humor'], ['gif', 'GIFs'], ['sticker', 'Figurinhas']] as const).map(([id, label]) => (
                    <button key={id} type="button" role="tab" aria-selected={faceTab === id} className={`composer-tab h-[34px] min-w-0 overflow-hidden rounded-full px-1.5 text-[12.5px] font-semibold whitespace-nowrap ${faceTab === id ? 'bg-[#6644e0] text-white shadow-[0_6px_14px_-6px_rgba(102,68,224,.7)]' : 'bg-white text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff,0_0_0_1px_#e8e4f4] hover:bg-[#f6f3ff] hover:text-[#4f33b8]'}`} onClick={() => setFaceTab(id)}>{label}</button>
                  ))}
                </div>
                {faceTab === 'emoji' ? <div className="min-h-0 flex-1"><ComposerExtras embedded="emoji" onEmoji={insertEmoji} /></div> : null}
                {faceTab === 'gif' ? <div className="min-h-0 flex-1"><ComposerExtras embedded="gif" onEmoji={insertEmoji} onGif={(url) => { if (blocks.filter((block) => block.type === 'image').length < 10) placeImage(url, 'gif'); }} onPicked={() => setMenu(null)} /></div> : null}
                {faceTab === 'sticker' ? <ComposerExtras embedded="sticker" onEmoji={insertEmoji} onSticker={(url) => { if (blocks.filter((block) => block.type === 'image').length < 10) placeImage(url, 'sticker'); }} onPicked={() => setMenu(null)} /> : null}
                {faceTab === 'mood' ? (
                  <div>
                    <div role="listbox" aria-label="Humor" className="flex flex-col gap-2">
                      {MOODS.map((mood) => (
                        <button key={mood.id} type="button" role="option" aria-selected={moodId === mood.id} onClick={() => setMoodId(mood.id)} className={`composer-mood flex h-10 w-full items-center gap-2.5 rounded-full bg-white px-3.5 text-left text-[13px] font-semibold shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff] ${moodId === mood.id ? 'bg-[#f6f3ff] text-[#4f33b8] shadow-[0_0_0_1.5px_#7c5cf5]' : 'text-[#4a4560] hover:bg-[#f6f3ff] hover:text-[#4f33b8]'}`}>
                          <Emoji emoji={mood.emoji} className="h-[18px] w-[18px]" />
                          {mood.label}
                        </button>
                      ))}
                    </div>
                    {feeling ? (
                      <div className="mt-2 space-y-2 border-t border-[#EDE7F3] px-1 pt-2">
                        <p className="text-[12px] text-muted-foreground">Quem vê o sentimento: {moodLabel}</p>
                        <div className="flex flex-wrap gap-1">
                          {([['team', 'Público'], ['management', 'Somente gestão'], ['self', 'Somente eu']] as const).map(([id, label]) => (
                            <button key={id} type="button" aria-pressed={moodAudience === id} onClick={() => setMoodAudience(id)} className={`rounded-full px-2 py-1 text-[12px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4600F3]/40 ${moodAudience === id ? 'bg-[#EDE7FE] font-semibold text-[#3600C2]' : 'text-[#3C3952] hover:bg-[#F6F4FC]'}`}>{label}</button>
                          ))}
                        </div>
                        <label className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
                          <input type="checkbox" checked={shareMood} onChange={(event) => setShareMood(event.target.checked)} className="accent-[#4600F3]" />
                          Atualizar humor da equipe
                        </label>
                        <button type="button" className="text-[12px] font-medium text-[#4600F3]" onClick={() => setMoodId(null)}>Remover sentimento</button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
            {menu === 'lock' ? (
              <div role="menu" aria-label="Visibilidade da publicação" className="flex flex-col gap-[7px]">
                <button type="button" role="menuitemradio" aria-checked={audience === 'team'} onClick={() => { setAudience('team'); setMenu(null); }} className={`composer-choice flex min-h-[42px] w-full items-center gap-3 rounded-full bg-white px-4 py-1.5 text-left text-[13.5px] font-semibold shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff] ${audience === 'team' ? 'bg-[#f6f3ff] text-[#4f33b8] shadow-[0_0_0_1.5px_#7c5cf5]' : 'text-[#4a4560] hover:bg-[#f6f3ff] hover:text-[#4f33b8]'}`}>
                  <Users className="h-[18px] w-[18px] shrink-0 text-[#7c5cf5]" />
                  <span>Todos<small className="mt-px block text-[11px] font-medium text-[#8a85a0]">Toda a equipe vê</small></span>
                </button>
                <button type="button" role="menuitemradio" aria-checked={audience === 'management'} onClick={() => { setAudience('management'); setMenu(null); }} className={`composer-choice flex min-h-[42px] w-full items-center gap-3 rounded-full bg-white px-4 py-1.5 text-left text-[13.5px] font-semibold shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff] ${audience === 'management' ? 'bg-[#f6f3ff] text-[#4f33b8] shadow-[0_0_0_1.5px_#7c5cf5]' : 'text-[#4a4560] hover:bg-[#f6f3ff] hover:text-[#4f33b8]'}`}>
                  <Lock className="h-[18px] w-[18px] shrink-0 text-[#d98a14]" />
                  <span>Só gestão<small className="mt-px block text-[11px] font-medium text-[#8a85a0]">Apenas a gestão vê</small></span>
                </button>
              </div>
            ) : null}
            {menu === 'add' ? (
              <div role="menu" aria-label="Adicionar conteúdo" className="flex flex-col gap-[7px]">
                <MenuAction icon={ImagePlus} label="Foto" onClick={() => { setMenu(null); photoRef.current?.click(); }} />
                <MenuAction icon={Video} label="Vídeo" onClick={() => { setMenu(null); videoRef.current?.click(); }} />
                <MenuAction icon={AudioLines} label="Áudio" onClick={() => { setMenu(null); audioRef.current?.click(); }} />
                <MenuAction icon={FileText} label="Documento" onClick={() => { setMenu(null); fileRef.current?.click(); }} />
                <MenuAction icon={ListChecks} label="Enquete" onClick={openPoll} />
              </div>
            ) : null}
          </div>,
        document.body,
      ) : null}
      {pollDraft ? createPortal(
        <div className="composer-shade fixed inset-0 z-[80] grid place-items-center bg-[rgba(31,27,46,.4)] p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setPollDraft(null); }}>
          <form onSubmit={savePoll} className="composer-sheet max-h-[calc(100vh-32px)] w-[min(440px,100%)] overflow-y-auto rounded-[22px] bg-white px-[26px] pt-6 pb-[22px] shadow-[0_30px_80px_-20px_rgba(79,51,184,.45)] [scrollbar-width:none]" autoComplete="off">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="flex items-center gap-2.5 text-[18px] font-bold text-[#1f1b2e]"><ListChecks className="h-5 w-5 text-[#6644e0]" />Nova enquete</h2>
              <button type="button" aria-label="Fechar" onClick={() => setPollDraft(null)} className="grid h-[30px] w-[30px] place-items-center rounded-full text-[18px] text-[#8a85a0] hover:bg-[#f6f3ff] hover:text-[#6644e0]">×</button>
            </div>
            <label className="mb-2 block text-[11px] font-semibold tracking-[0.08em] text-[#8a85a0] uppercase" htmlFor="enquete-pergunta">Pergunta</label>
            <input id="enquete-pergunta" value={pollDraft.question} maxLength={120} placeholder="O que você quer perguntar?" onChange={(event) => setPollDraft({ ...pollDraft, question: event.target.value })} className={`h-11 w-full rounded-[14px] border-[1.5px] bg-[#f6f5fa] px-3.5 text-sm outline-none focus:border-[#9b82ff] focus:bg-white ${pollTried && !pollDraft.question.trim() ? 'border-[#e5484d]' : 'border-transparent'}`} />
            <div className="mt-[18px] mb-2.5 flex flex-col gap-2">
              {pollDraft.options.map((option, index) => (
                <div key={index} className="flex items-center gap-2">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#ece6ff] text-[11px] font-bold text-[#4f33b8]">{index + 1}</span>
                  <input value={option} maxLength={60} placeholder={`Opção ${index + 1}`} onChange={(event) => setPollDraft({ ...pollDraft, options: pollDraft.options.map((item, itemIndex) => itemIndex === index ? event.target.value : item) })} className={`h-11 min-w-0 flex-1 rounded-[14px] border-[1.5px] bg-[#f6f5fa] px-3.5 text-sm outline-none focus:border-[#9b82ff] focus:bg-white ${pollTried && !option.trim() ? 'border-[#e5484d]' : 'border-transparent'}`} />
                  {pollDraft.options.length > 2 ? <button type="button" aria-label={`Remover opção ${index + 1}`} onClick={() => setPollDraft({ ...pollDraft, options: pollDraft.options.filter((_, itemIndex) => itemIndex !== index) })} className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full text-[17px] text-[#8a85a0] hover:bg-[#fff1f1] hover:text-[#e5484d]">×</button> : null}
                </div>
              ))}
            </div>
            {pollDraft.options.length < 6 ? <button type="button" onClick={() => setPollDraft({ ...pollDraft, options: [...pollDraft.options, ''] })} className="mb-3 px-1 py-1.5 text-[13px] font-semibold text-[#6644e0]">+ Adicionar opção</button> : null}
            <label className="mt-1 flex w-fit cursor-pointer items-center gap-[9px] text-[13px] text-[#4a4560] select-none">
              <input type="checkbox" checked={pollDraft.multiple} onChange={(event) => setPollDraft({ ...pollDraft, multiple: event.target.checked })} className="peer sr-only" />
              <span className="relative h-5 w-[34px] shrink-0 rounded-full bg-[#d9d5e8] transition peer-checked:bg-[#7c5cf5] after:absolute after:top-0.5 after:left-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow-[0_1px_3px_rgba(0,0,0,.2)] after:transition peer-checked:after:translate-x-[14px]" />
              Permitir várias respostas
            </label>
            <label className="mt-3 flex w-fit cursor-pointer items-center gap-[9px] text-[13px] text-[#4a4560] select-none">
              <input type="checkbox" checked={pollDraft.showVoters} onChange={(event) => setPollDraft({ ...pollDraft, showVoters: event.target.checked })} className="peer sr-only" />
              <span className="relative h-5 w-[34px] shrink-0 rounded-full bg-[#d9d5e8] transition peer-checked:bg-[#7c5cf5] after:absolute after:top-0.5 after:left-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow-[0_1px_3px_rgba(0,0,0,.2)] after:transition peer-checked:after:translate-x-[14px]" />
              Mostrar usuários
            </label>
            <label className="mt-4 mb-2 block text-[11px] font-semibold tracking-[0.08em] text-[#8a85a0] uppercase" htmlFor="enquete-encerra">Encerra</label>
            <input id="enquete-encerra" type="datetime-local" value={pollDraft.closes} onChange={(event) => setPollDraft({ ...pollDraft, closes: event.target.value })} className="h-11 w-full rounded-[14px] border-[1.5px] border-transparent bg-[#f6f5fa] px-3.5 text-sm outline-none focus:border-[#9b82ff] focus:bg-white" />
            <div className="mt-5 flex justify-end gap-2 border-t border-[#e8e4f4] pt-4">
              <button type="button" onClick={() => setPollDraft(null)} className="rounded-[11px] px-5 py-[11px] text-sm font-semibold text-[#6b6682] hover:bg-[#f6f3ff]">Cancelar</button>
              <button type="submit" className="rounded-[11px] bg-[#6644e0] px-5 py-[11px] text-sm font-semibold text-white shadow-[0_8px_18px_-8px_rgba(102,68,224,.8)] hover:bg-[#4f33b8]">Adicionar enquete</button>
            </div>
          </form>
        </div>,
        document.body,
      ) : null}
      {editing ? <ImageAdjust holdCrop file={editing} onCancel={() => { photoQueue.current = []; setEditing(null); }} onConfirm={(file) => void confirmImage(file)} /> : null}
      {audioFile ? <AudioTrim file={audioFile} onCancel={() => setAudioFile(null)} onConfirm={(clipFile, clip) => { setAudioFile(null); void uploadAttachment(clipFile, 'audio', clip); }} /> : null}
    </form>
  );
};

const MenuAction: FC<{ icon: FC<{ className?: string }>; label: string; onClick: () => void }> = ({ icon: Icon, label, onClick }) => (
  <button type="button" role="menuitem" onClick={onClick} className="composer-choice flex h-[42px] w-full items-center gap-3 rounded-full bg-white px-4 text-left text-[13.5px] font-semibold text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff] hover:bg-[#f6f3ff] hover:text-[#4f33b8]">
    <Icon className="h-[18px] w-[18px] shrink-0 text-[#7c5cf5]" />
    {label}
  </button>
);
