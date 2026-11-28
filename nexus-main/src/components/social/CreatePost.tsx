import { AudioLines, FileText, ImagePlus, ListChecks, Loader2, Lock, Mic, Plus, Send, Smile, Users, Video, X } from 'lucide-react';
import { type ChangeEvent, type ClipboardEvent, type DragEvent, type FC, type FormEvent, type KeyboardEvent, type MouseEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { Emoji, EmojiText } from '@/components/Emoji';
import { MOODS } from '@/components/shell/TeamMood';
import { uploadMedia } from '@/lib/feed';
import { actor } from '@/lib/session';
import { AudioTrim } from './AudioTrim';
import { ComposerExtras } from './ComposerExtras';
import { ImageAdjust } from './ImageAdjust';
import type { Attachment, PollOption, PostBlock } from './types';

const VIDEO_MAX = 200 * 1024 * 1024;
const DOC_MAX = 40 * 1024 * 1024;
const AUDIO_MAX = 80 * 1024 * 1024;

type DraftBlock = { id: string; type: 'text'; text: string } | { id: string; type: 'image'; url: string; display?: 'sticker' | 'gif'; frame?: 'sm' | 'md' | 'lg' };

export type JournalShare = { id: string; title: string; summary: string; href: string; cover?: string };

export type NewPostDraft = {
  body: string;
  images?: string[];
  blocks?: PostBlock[];
  attachment?: Attachment;
  attachments?: Attachment[];
  poll?: PollOption[];
  pollMultiple?: boolean;
  pollClosesAt?: string;
  audience?: 'team' | 'management';
  mood?: string;
  moodAudience?: 'team' | 'management' | 'self';
  shareMood?: boolean;
  kind?: 'announcement';
  bannerTitle?: string;
  journalHref?: string;
  nonce?: string;
};

function clipboardFile(data: DataTransfer | null) {
  if (!data) return null;
  const direct = [...data.files].find((file) => file.type.startsWith('image/') || file.type.startsWith('video/'));
  if (direct) return direct;
  for (const item of data.items) {
    if (item.kind === 'file' && (item.type.startsWith('image/') || item.type.startsWith('video/'))) return item.getAsFile();
  }
  return null;
}

export const CreatePost: FC<{ onPublish: (draft: NewPostDraft) => void | Promise<void>; journal?: JournalShare | null; onClearJournal?: () => void }> = ({ onPublish, journal, onClearJournal }) => {
  const [blocks, setBlocks] = useState<DraftBlock[]>([{ id: 'texto', type: 'text', text: '' }]);
  const [videoPreview, setVideoPreview] = useState('');
  const [editing, setEditing] = useState<File | null>(null);
  const [queue, setQueue] = useState<File[]>([]);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [pollMultiple, setPollMultiple] = useState(false);
  const [pollCloses, setPollCloses] = useState('');
  const [recording, setRecording] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const live = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  useEffect(() => () => {
    const media = recorder.current;
    if (media && media.state !== 'inactive') {
      media.onstop = null;
      media.ondataavailable = null;
      try { media.stop(); } catch { /* a gravação já tinha parado */ }
    }
    live.current?.getTracks().forEach((track) => track.stop());
  }, []);
  const [progress, setProgress] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [pollOpen, setPollOpen] = useState(false);
  const [options, setOptions] = useState(['', '']);
  const [over, setOver] = useState(false);
  const [moodId, setMoodId] = useState<string | null>(null);
  const [menu, setMenu] = useState<'face' | 'lock' | 'add' | null>(null);
  const [faceTab, setFaceTab] = useState<'emoji' | 'mood' | 'gif' | 'sticker'>('emoji');
  const [anchor, setAnchor] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null);
  const [audience, setAudience] = useState<'team' | 'management'>('team');
  const [moodAudience, setMoodAudience] = useState<'team' | 'management' | 'self'>('team');
  const [shareMood, setShareMood] = useState(true);
  const focusId = useRef('texto');
  const fields = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const photoRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function openEditor(files: File[]) {
    const [next, ...rest] = files;
    setQueue(rest);
    setEditing(next ?? null);
  }

  function placeImage(url: string, display?: 'sticker' | 'gif') {
    const imageId = `imagem-${Date.now()}`;
    const textId = `texto-${Date.now()}`;
    let focus = focusId.current;
    setBlocks((current) => {
      if (current.filter((block) => block.type === 'image').length >= 10) return current;
      const index = Math.max(0, current.findIndex((block) => block.id === focusId.current));
      const next = [...current];
      next.splice(index + 1, 0, { id: imageId, type: 'image', url, display });
      if (next[index + 2]?.type !== 'text') {
        next.splice(index + 2, 0, { id: textId, type: 'text', text: '' });
        focus = textId;
      } else if (next[index + 2]?.type === 'text') {
        focus = next[index + 2].id;
      }
      return next;
    });
    focusId.current = focus;
    requestAnimationFrame(() => fields.current[focus]?.focus());
  }

  function addImages(files: File[]) {
    const photos = files.filter((file) => file.type !== 'image/gif');
    const gifs = files.filter((file) => file.type === 'image/gif');
    const count = blocks.filter((block) => block.type === 'image').length;
    if (count + files.length > 10) {
      toast.error('É possível enviar até 10 fotos.');
      return;
    }
    gifs.forEach((file) => void uploadImage(file));
    if (photos.length > 0) openEditor(photos);
  }

  function readImage(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])].filter((file) => file.type.startsWith('image/'));
    event.target.value = '';
    addImages(files);
  }

  async function uploadImage(file: File) {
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

  async function confirmImage(file: File) {
    setEditing(null);
    await uploadImage(file);
    const [next, ...rest] = queue;
    setQueue(rest);
    setEditing(next ?? null);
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
      setAttachments((current) => [...current, { type, name: type === 'audio' ? 'Áudio' : (uploaded.name || file.name), url: uploaded.url, start: clip?.start, duration: clip?.duration }]);
      return true;
    } catch {
      toast.error('Não foi possível enviar o arquivo. Tente novamente.');
      return false;
    } finally {
      setProgress(null);
    }
  }

  function clearVideo() {
    setVideoPreview((current) => {
      if (current.startsWith('blob:')) URL.revokeObjectURL(current);
      return '';
    });
    setAttachments((current) => current.filter((item) => item.type !== 'video' || item.url !== videoPreview));
  }

  function takeVideo(file: File) {
    if (file.size > VIDEO_MAX) {
      toast.error('O vídeo passa de 200 MB.');
      return;
    }
    const local = URL.createObjectURL(file);
    setVideoPreview((current) => {
      if (current.startsWith('blob:')) URL.revokeObjectURL(current);
      return local;
    });
    void uploadAttachment(file, 'video').then((ok) => {
      if (!ok) {
        URL.revokeObjectURL(local);
        setVideoPreview((current) => current === local ? '' : current);
      }
    });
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
    if (file.type.startsWith('video/') || /\.(mp4|mov|webm|mkv)$/i.test(file.name)) return 'video';
    if (file.type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|aac)$/i.test(file.name)) return 'audio';
    return 'document';
  }

  function receiveFiles(files: File[]) {
    const images = files.filter((file) => fileKind(file) === 'image');
    if (images.length > 0) addImages(images);
    files.filter((file) => fileKind(file) === 'video').forEach((file) => takeVideo(file));
    files.filter((file) => fileKind(file) === 'audio').forEach((file) => takeAudio(file));
    files.filter((file) => fileKind(file) === 'document').forEach((file) => { void uploadAttachment(file, 'document'); });
  }

  function onDropFiles(event: DragEvent<HTMLFormElement>) {
    event.preventDefault();
    setOver(false);
    receiveFiles([...event.dataTransfer.files]);
  }

  function readFile(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    const images = files.filter((file) => file.type.startsWith('image/') && file.type !== 'image/gif');
    const gifs = files.filter((file) => file.type === 'image/gif');
    if (images.length) addImages(images);
    gifs.forEach((file) => { void uploadImage(file); });
    files.filter((file) => !file.type.startsWith('image/')).forEach((file) => { void uploadAttachment(file, 'document'); });
  }

  async function toggleRecord() {
    if (recorder.current && recorder.current.state === 'recording') {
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
        setRecording(false);
        recorder.current = null;
        const blob = new Blob(chunks.current, { type: media.mimeType || 'audio/webm' });
        if (blob.size < 1) return;
        takeAudio(new File([blob], 'gravacao.webm', { type: blob.type || 'audio/webm' }));
      };
      recorder.current = media;
      media.start();
      setRecording(true);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      live.current = null;
      toast.error('Não foi possível usar o microfone.');
    }
  }

  function pasteMedia(event: ClipboardEvent<HTMLTextAreaElement>) {
    const file = clipboardFile(event.clipboardData);
    if (!file) return;
    event.preventDefault();
    if (file.type.startsWith('video/')) {
      if (file.size > VIDEO_MAX) {
        toast.error('O vídeo passa de 200 MB.');
        return;
      }
      const local = URL.createObjectURL(file);
      setVideoPreview((current) => {
        if (current.startsWith('blob:')) URL.revokeObjectURL(current);
        return local;
      });
      void uploadAttachment(file, 'video').then((ok) => {
        if (!ok) {
          URL.revokeObjectURL(local);
          setVideoPreview((current) => current === local ? '' : current);
        }
      });
      return;
    }
    if (blocks.filter((block) => block.type === 'image').length >= 10) {
      toast.error('É possível enviar até 10 fotos.');
      return;
    }
    void uploadImage(file);
  }

  async function publish(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    const content: PostBlock[] = [];
    for (const block of blocks) {
      if (block.type === 'image') content.push({ type: 'image', url: block.url, ...(block.display ? { display: block.display } : {}), ...(block.frame ? { frame: block.frame } : {}) });
      else if (block.text.trim()) content.push({ type: 'text', text: block.text.trim() });
    }
    const body = content.flatMap((block) => block.type === 'text' ? [block.text] : []).join('\n\n');
    const images = content.flatMap((block) => block.type === 'image' ? [block.url] : []);
    const labels = pollOpen ? options.map((label) => label.trim()).filter(Boolean) : [];
    const poll = labels.map((label, index) => ({ id: `opt-${index}`, label, votes: 0 }));
    if (pollOpen && new Set(labels.map((label) => label.toLowerCase())).size !== labels.length) {
      toast.error('As opções da enquete não podem se repetir.');
      return;
    }
    const hasMedia = images.length > 0 || attachments.length > 0 || Boolean(journal);
    if ((!body && !hasMedia) || (pollOpen && labels.length < 2)) return;
    setSending(true);
    try {
      const feeling = MOODS.find((item) => item.id === moodId);
      await onPublish({
        body,
        images,
        blocks: content,
        attachment: attachments[0],
        attachments,
        poll: pollOpen ? poll : undefined,
        pollMultiple: pollOpen ? pollMultiple : undefined,
        pollClosesAt: pollOpen && pollCloses ? new Date(pollCloses).toISOString() : undefined,
        audience,
        mood: feeling?.emoji,
        moodAudience: feeling ? moodAudience : undefined,
        shareMood: Boolean(feeling) && shareMood,
        kind: journal ? 'announcement' : undefined,
        bannerTitle: journal?.title,
        journalHref: journal?.href,
        nonce: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      });
      setBlocks([{ id: 'texto', type: 'text', text: '' }]);
      focusId.current = 'texto';
      clearVideo();
      setAttachments([]);
      setPollOpen(false);
      setPollMultiple(false);
      setPollCloses('');
      setOptions(['', '']);
      setMoodId(null);
      setMenu(null);
      setAudience('team');
      setMoodAudience('team');
      setShareMood(true);
      onClearJournal?.();
    } catch {
      /* o mural já mostra o erro */
    } finally {
      setSending(false);
      setProgress(null);
    }
  }

  function insertEmoji(emoji: string) {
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
    if ((event.key === 'Backspace' || event.key === 'Delete') && atStart) {
      const previous = blocks[index - 1];
      if (previous?.type === 'image') {
        event.preventDefault();
        const earlier = blocks[index - 2];
        removeImage(previous.id);
        if (earlier?.type === 'text') requestAnimationFrame(() => fields.current[earlier.id]?.focus());
        return;
      }
    }
    if (event.key === 'Delete' && atEnd) {
      const next = blocks[index + 1];
      if (next?.type === 'image') {
        event.preventDefault();
        removeImage(next.id);
      }
    }
  }

  function removeImage(id: string) {
    setBlocks((current) => {
      const next: DraftBlock[] = [];
      for (const block of current) {
        if (block.id === id) continue;
        const previous = next[next.length - 1];
        if (block.type === 'text' && previous?.type === 'text') {
          previous.text = [previous.text, block.text].filter(Boolean).join('\n');
          continue;
        }
        next.push(block);
      }
      if (!next.some((block) => block.type === 'text')) next.unshift({ id: 'texto', type: 'text', text: '' });
      return next;
    });
  }

  const textReady = blocks.some((block) => block.type === 'text' && block.text.trim());
  const imageReady = blocks.some((block) => block.type === 'image');
  const ready = !sending && progress === null && (textReady || imageReady || attachments.length > 0 || Boolean(journal)) && (!pollOpen || options.filter((item) => item.trim()).length >= 2);
  const user = actor();
  const feeling = MOODS.find((item) => item.id === moodId);
  const moodLabel = moodAudience === 'self' ? 'Somente eu' : moodAudience === 'management' ? 'Somente a gestão' : 'Público';

  useEffect(() => {
    if (!menu) return;
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') setMenu(null);
    }
    function onPointer(event: PointerEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-composer-menu], [data-composer-tool]')) return;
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

  function toggleMenu(next: 'face' | 'lock' | 'add', event: MouseEvent<HTMLButtonElement>) {
    if (menu === next) {
      setMenu(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const width = next === 'face' ? Math.min(320, window.innerWidth - 16) : Math.min(220, window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const top = rect.bottom + 8;
    const maxHeight = Math.min(360, Math.max(160, window.innerHeight - top - 8));
    setAnchor({ top, left, width, maxHeight });
    setMenu(next);
  }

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
      className="unica-surface relative p-5"
    >
      <div className="flex items-start gap-3">
        <img src={user.avatar} alt="" className="mt-1 h-10 w-10 shrink-0 rounded-full bg-muted object-cover" />
        <div className="min-w-0 flex-1">
          <div className={`rounded-[var(--ds-radius-sm)] border bg-[var(--ds-surface)] px-3 py-2 transition-all duration-[180ms] focus-within:border-[var(--ds-purple)] focus-within:bg-white focus-within:ring-[3px] focus-within:ring-[var(--ds-purple)]/15 ${over ? 'border-[var(--ds-purple)] ring-[3px] ring-[var(--ds-purple)]/15' : 'border-[var(--ds-divider)]'}`}>
            {blocks.map((block, index) => block.type === 'text' ? (
              <div key={block.id} className={!block.text && blocks[index + 1]?.type === 'image' ? 'h-0 overflow-hidden' : index === 0 ? 'relative min-h-10' : 'relative mt-2 min-h-8'}>
                <div aria-hidden className="pointer-events-none max-h-[180px] overflow-y-auto whitespace-pre-wrap break-words text-[13.5px] leading-5 [scrollbar-width:none]">
                  {block.text ? <EmojiText text={block.text} className="h-[1.1em] w-[1.1em]" /> : <span className="text-muted-foreground">{index === 0 ? (journal ? 'Escreva uma legenda se quiser...' : 'Compartilhe algo com a equipe...') : ''}</span>}
                  {block.text.endsWith('\n') ? <br /> : null}
                </div>
                <textarea
                  ref={(node) => { fields.current[block.id] = node; }}
                  id={index === 0 ? 'novo-post' : undefined}
                  aria-label="Publicação"
                  value={block.text}
                  rows={1}
                  onFocus={() => { focusId.current = block.id; }}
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
                  className="absolute inset-0 h-full w-full resize-none overflow-y-auto bg-transparent text-[13.5px] leading-5 text-transparent caret-[#1f1b2e] outline-none [-webkit-text-fill-color:transparent]"
                />
              </div>
            ) : (
              <div key={block.id} className={`relative ${(() => { const previous = blocks[index - 1]; return previous?.type === 'text' && previous.text.trim() ? 'mt-2' : ''; })()} ${block.display ? 'w-24' : block.frame === 'sm' ? 'max-w-[220px]' : block.frame === 'lg' ? '' : 'max-w-md'}`}>
                <img src={block.url} alt="" className={block.display ? 'h-24 w-24 rounded-xl bg-[#F5F1FF] object-contain' : `w-full rounded-xl object-contain ${block.frame === 'sm' ? 'max-h-40' : block.frame === 'lg' ? 'max-h-[640px]' : 'max-h-80'}`} />
                {block.display ? null : (
                  <span className="absolute bottom-1 left-1 flex gap-1">
                    {(['sm', 'md', 'lg'] as const).map((size) => (
                      <button key={size} type="button" aria-label={size === 'sm' ? 'Imagem pequena' : size === 'lg' ? 'Imagem grande' : 'Imagem média'} aria-pressed={(block.frame ?? 'md') === size} onClick={() => setBlocks((current) => current.map((item) => item.id === block.id && item.type === 'image' ? { ...item, frame: size } : item))} className={`grid h-6 w-6 place-items-center rounded-full text-[10px] font-semibold ${(block.frame ?? 'md') === size ? 'bg-[#4600F3] text-white' : 'bg-white/90 text-[#3600C2]'}`}>{size === 'sm' ? 'P' : size === 'lg' ? 'G' : 'M'}</button>
                    ))}
                  </span>
                )}
                <button type="button" onClick={() => removeImage(block.id)} className="absolute right-1 top-1 rounded-full bg-background/90 p-1" aria-label={block.display === 'gif' ? 'Remover GIF' : block.display === 'sticker' ? 'Remover figurinha' : 'Remover foto'}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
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
          <p className="mb-1 text-xs text-muted-foreground">{progress === 0 && videoPreview ? 'Preparando o vídeo...' : `Enviando ${Math.round(progress * 100)}%`}</p>
          <div className="h-1 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
        </div>
      ) : null}

      {videoPreview ? (
        <div className="relative mt-3 overflow-hidden rounded-xl bg-black">
          <video src={videoPreview} controls preload="metadata" playsInline className="max-h-80 w-full" />
          <button type="button" onClick={clearVideo} className="absolute right-2 top-2 rounded-full bg-background/90 p-1" aria-label="Remover vídeo">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}
      {attachments.map((item, index) => (
        <div key={`${item.url}-${index}`} className="mt-3">
          {item.type === 'video' && item.url ? (
            <div className="relative overflow-hidden rounded-xl bg-black">
              <video src={item.url} controls preload="metadata" playsInline className="max-h-80 w-full" />
              <button type="button" onClick={() => setAttachments((current) => current.filter((_, itemIndex) => itemIndex !== index))} className="absolute right-2 top-2 rounded-full bg-background/90 p-1" aria-label="Remover vídeo"><X className="h-4 w-4" /></button>
            </div>
          ) : null}
          {item.type === 'audio' && item.url ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2 text-sm">
              <span className="flex min-w-0 items-center gap-2"><AudioLines className="h-4 w-4 text-primary" />{item.name}</span>
              <button type="button" onClick={() => setAttachments((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label="Remover áudio"><X className="h-4 w-4" /></button>
            </div>
          ) : null}
          {item.type === 'document' ? (
            <div className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm">
              <span className="flex items-center gap-2"><FileText className="h-4 w-4 text-primary" />{item.name}</span>
              <button type="button" onClick={() => setAttachments((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label="Remover documento"><X className="h-4 w-4" /></button>
            </div>
          ) : null}
        </div>
      ))}

      {pollOpen ? (
        <div className="mt-3 space-y-2">
          {options.map((option, index) => (
            <div key={index} className="flex items-center gap-2">
              <input
                value={option}
                onChange={(event) => setOptions((current) => current.map((item, itemIndex) => (itemIndex === index ? event.target.value : item)))}
                placeholder={`Opção ${index + 1}`}
                className="h-10 min-w-0 flex-1 rounded-xl border border-border px-3 text-sm outline-none focus-visible:border-primary"
              />
              {options.length > 2 ? <button type="button" aria-label={`Remover opção ${index + 1}`} onClick={() => setOptions((current) => current.filter((_, itemIndex) => itemIndex !== index))}><X className="h-4 w-4" /></button> : null}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {options.length < 12 ? (
              <button type="button" onClick={() => setOptions((current) => [...current, ''])} className="text-sm font-medium text-primary">
                Adicionar opção
              </button>
            ) : null}
            <label className="flex items-center gap-2 text-sm text-[#3C3952]">
              <input type="checkbox" checked={pollMultiple} onChange={(event) => setPollMultiple(event.target.checked)} className="accent-[#4600F3]" />
              Mais de uma opção
            </label>
            <label className="flex items-center gap-2 text-sm text-[#3C3952]">
              Encerra
              <input type="datetime-local" value={pollCloses} onChange={(event) => setPollCloses(event.target.value)} className="h-9 rounded-xl border border-border px-2 text-sm outline-none" />
            </label>
          </div>
        </div>
      ) : null}

      <div className="mt-2 flex items-center gap-1.5">
        <input ref={photoRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple className="hidden" onChange={readImage} />
        <input ref={videoRef} type="file" accept="video/*" multiple className="hidden" onChange={readVideo} />
        <input ref={audioRef} type="file" accept="audio/*" multiple className="hidden" onChange={readAudio} />
        <input ref={fileRef} type="file" multiple className="hidden" onChange={readFile} />
        <button type="button" data-composer-tool aria-label={feeling ? `Humor: ${feeling.label}` : 'Emojis, humor, GIFs e figurinhas'} aria-expanded={menu === 'face'} title={feeling ? feeling.label : 'Emojis, humor, GIFs e figurinhas'} onClick={(event) => toggleMenu('face', event)} className={`relative grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#EDE7FE] text-[#4600F3] transition-colors hover:bg-[#EBD4F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4600F3]/40 active:bg-[#E0D6FC] ${menu === 'face' || feeling ? 'ring-2 ring-[#4600F3]/30' : ''}`}>
          <Smile className="h-3.5 w-3.5" />
          {feeling ? <span className="absolute -bottom-0.5 -right-0.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-white ring-1 ring-[#E0D6FC]"><Emoji emoji={feeling.emoji} className="h-3 w-3" /></span> : null}
        </button>
        <button type="button" data-composer-tool aria-label={audience === 'management' ? 'Somente gestão' : 'Público'} aria-pressed={audience === 'management'} aria-expanded={menu === 'lock'} title={audience === 'management' ? 'Somente gestão' : 'Público'} onClick={(event) => toggleMenu('lock', event)} className={`grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#EDE7FE] text-[#4600F3] transition-colors hover:bg-[#EBD4F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4600F3]/40 active:bg-[#E0D6FC] ${menu === 'lock' || audience === 'management' ? 'ring-2 ring-[#4600F3]/30' : ''}`}>
          <Lock className="h-3.5 w-3.5" />
        </button>
        <button type="button" data-composer-tool aria-label="Adicionar conteúdo" aria-expanded={menu === 'add'} title="Adicionar conteúdo" onClick={(event) => toggleMenu('add', event)} className={`grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#EDE7FE] text-[#4600F3] transition-colors hover:bg-[#EBD4F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4600F3]/40 active:bg-[#E0D6FC] ${menu === 'add' ? 'ring-2 ring-[#4600F3]/30' : ''}`}>
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button type="button" aria-label={recording ? 'Parar gravação' : 'Gravar áudio'} aria-pressed={recording} title={recording ? 'Parar gravação' : 'Gravar áudio'} onClick={() => void toggleRecord()} className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${recording ? 'bg-[#DB2777] text-white' : 'bg-[#EDE7FE] text-[#4600F3]'}`}>
          <Mic className="h-3.5 w-3.5" />
        </button>
        <button type="submit" aria-label="Publicar" title="Publicar" aria-busy={sending} disabled={!ready} className="ml-auto grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#6644e0] text-white shadow-none transition-colors outline-none hover:bg-[#4f33b8] focus-visible:ring-0 disabled:cursor-not-allowed disabled:bg-[#d9ccff] disabled:opacity-100">
          {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
        </button>
      </div>
        </div>
      </div>
      {menu && anchor ? createPortal(
          <div data-composer-menu className="fixed z-[80] overflow-auto rounded-2xl border border-[#EDE7F3] bg-white p-2 shadow-sm" style={{ top: anchor.top, left: anchor.left, width: anchor.width, maxHeight: anchor.maxHeight }}>
            {menu === 'face' ? (
              <div>
                <div role="tablist" aria-label="Conteúdo da publicação" className="mb-2 grid grid-cols-4 gap-1">
                  {([['emoji', 'Emojis'], ['mood', 'Humor'], ['gif', 'GIFs'], ['sticker', 'Figurinhas']] as const).map(([id, label]) => (
                    <button key={id} type="button" role="tab" aria-selected={faceTab === id} className={`rounded-full px-1 py-1 text-[12px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4600F3]/40 ${faceTab === id ? 'bg-[#4600F3] text-white' : 'bg-[#F5F1FF] text-[#3600C2]'}`} onClick={() => setFaceTab(id)}>{label}</button>
                  ))}
                </div>
                {faceTab === 'emoji' ? <ComposerExtras embedded="emoji" onEmoji={insertEmoji} /> : null}
                {faceTab === 'gif' ? <ComposerExtras embedded="gif" onEmoji={insertEmoji} onGif={(url) => { if (blocks.filter((block) => block.type === 'image').length < 10) placeImage(url, 'gif'); }} onPicked={() => setMenu(null)} /> : null}
                {faceTab === 'sticker' ? <ComposerExtras embedded="sticker" onEmoji={insertEmoji} onSticker={(url) => { if (blocks.filter((block) => block.type === 'image').length < 10) placeImage(url, 'sticker'); }} onPicked={() => setMenu(null)} /> : null}
                {faceTab === 'mood' ? (
                  <div>
                    <div role="listbox" aria-label="Humor">
                      {MOODS.map((mood) => (
                        <button key={mood.id} type="button" role="option" aria-selected={moodId === mood.id} onClick={() => setMoodId(mood.id)} className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4600F3]/40 ${moodId === mood.id ? 'bg-[#EDE7FE] text-[#3600C2]' : 'text-[#3C3952] hover:bg-[#F6F4FC]'}`}>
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
              <div role="menu" aria-label="Visibilidade da publicação">
                <button type="button" role="menuitemradio" aria-checked={audience === 'team'} onClick={() => { setAudience('team'); setMenu(null); }} className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4600F3]/40 ${audience === 'team' ? 'bg-[#EDE7FE] font-semibold text-[#3600C2]' : 'text-[#3C3952] hover:bg-[#F6F4FC]'}`}>
                  <Users className="h-4 w-4" />
                  Público
                </button>
                <button type="button" role="menuitemradio" aria-checked={audience === 'management'} onClick={() => { setAudience('management'); setMenu(null); }} className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4600F3]/40 ${audience === 'management' ? 'bg-[#EDE7FE] font-semibold text-[#3600C2]' : 'text-[#3C3952] hover:bg-[#F6F4FC]'}`}>
                  <Lock className="h-4 w-4" />
                  Somente gestão
                </button>
              </div>
            ) : null}
            {menu === 'add' ? (
              <div role="menu" aria-label="Adicionar conteúdo">
                <MenuAction icon={ImagePlus} label="Foto" onClick={() => { setMenu(null); photoRef.current?.click(); }} />
                <MenuAction icon={Video} label="Vídeo" onClick={() => { setMenu(null); videoRef.current?.click(); }} />
                <MenuAction icon={AudioLines} label="Áudio" onClick={() => { setMenu(null); audioRef.current?.click(); }} />
                <MenuAction icon={FileText} label="Documento" onClick={() => { setMenu(null); fileRef.current?.click(); }} />
                <MenuAction icon={ListChecks} label="Enquete" onClick={() => { setMenu(null); setPollOpen(true); }} />
              </div>
            ) : null}
          </div>,
        document.body,
      ) : null}
      {editing ? <ImageAdjust file={editing} onCancel={() => { setEditing(null); setQueue([]); }} onConfirm={(file) => void confirmImage(file)} /> : null}
      {audioFile ? <AudioTrim file={audioFile} onCancel={() => setAudioFile(null)} onConfirm={(clipFile, clip) => { setAudioFile(null); void uploadAttachment(clipFile, 'audio', clip); }} /> : null}
    </form>
  );
};

const MenuAction: FC<{ icon: FC<{ className?: string }>; label: string; onClick: () => void }> = ({ icon: Icon, label, onClick }) => (
  <button type="button" role="menuitem" onClick={onClick} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[13px] text-[#3C3952] hover:bg-[#F6F4FC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4600F3]/40">
    <Icon className="h-4 w-4 text-[#4600F3]" />
    {label}
  </button>
);
