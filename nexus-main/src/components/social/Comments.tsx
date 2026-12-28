import { AudioLines, FileText, ImagePlay, ImagePlus, Mic, Plus, Send, Smile, Sticker, Video, X } from 'lucide-react';
import { toast } from 'sonner';
import { useEffect, useState, useRef, type ClipboardEvent, type FC, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { FeedPhoto, FrameVideo } from './PhotoGallery';
import { WaveAudio } from './WaveAudio';
import { CommentThread, ReplyChip, type ThreadComment } from './CommentThread';
import { commentClock } from '@/lib/commentClock';
import { ComposerExtras } from './ComposerExtras';
import { EdgeCarets } from './EdgeCarets';
import { RecordingBar } from './RecordingBar';
import { breakHeight, enterBeside, fitComposerField, onlyNewlines, revealPiece, textRowVisible } from './composerBreak';
import { clipboardText, pasteFieldText, pastedTopics } from '@/lib/fieldPaste';
import { actor, shownAvatar, useLivePhoto } from '@/lib/session';
import { useTeamDirectory } from '@/lib/useTeamDirectory';
import { ComposerEmojiText } from '@/components/Emoji';
import { snapFieldCaret } from '@/lib/emojiCaret';
import { commentMediaList, type CommentBlock, type CommentDraft, type CommentMedia, type SocialComment } from './types';

type Piece =
  | { id: string; type: 'text'; text: string }
  | { id: string; type: CommentMedia['kind']; url: string; name?: string };

export type CommentSlot = {
  add: (media: CommentMedia) => void;
  swap: (from: string, to: string) => void;
  drop: (url: string) => void;
};

function textPiece(id: string, text = ''): Extract<Piece, { type: 'text' }> {
  return { id, type: 'text', text };
}

function pieceId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function insertPiece(current: Piece[], piece: Piece, place: { id: string; offset: number }, textId: string) {
  const next = current.length ? current.map((item) => ({ ...item })) : [textPiece('texto')];
  const index = next.findIndex((item) => item.id === place.id && item.type === 'text');
  const at = index >= 0 ? index : next.findIndex((item) => item.type === 'text');
  const host = next[at];
  if (!host || host.type !== 'text') {
    next.push(piece, textPiece(textId));
    return next;
  }
  const cut = Math.min(Math.max(0, place.offset), host.text.length);
  const before = host.text.slice(0, cut);
  const after = host.text.slice(cut);
  const parts: Piece[] = [];
  if (before || next.length === 1) parts.push({ ...host, text: before });
  parts.push(piece, textPiece(textId, after));
  next.splice(at, 1, ...parts);
  return next;
}

function withoutPiece(current: Piece[], id: string) {
  const next: Piece[] = [];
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
  if (!next.some((block) => block.type === 'text')) next.push(textPiece(pieceId('texto')));
  return next;
}

function draftFrom(pieces: Piece[], mention: string): CommentDraft | null {
  const blocks: CommentBlock[] = [];
  const hasFile = pieces.some((piece) => piece.type !== 'text');
  for (const piece of pieces) {
    if (piece.type === 'text') {
      if (piece.text.trim() || (hasFile && onlyNewlines(piece.text))) blocks.push({ type: 'text', text: piece.text });
      continue;
    }
    blocks.push({ type: piece.type, url: piece.url, ...(piece.name ? { name: piece.name } : {}) });
  }
  const media = blocks.flatMap((block) => (block.type === 'text' ? [] : [{ kind: block.type, url: block.url, ...(block.name ? { name: block.name } : {}) }]));
  const body = blocks.flatMap((block) => (block.type === 'text' ? [block.text.trim()] : [])).join('\n');
  const texts = blocks.flatMap((block) => (block.type === 'text' ? [block.text.trim()] : []));
  const onlyMention = Boolean(mention) && texts.length === 1 && texts[0] === mention;
  const uploading = media.some((item) => item.url.startsWith('blob:'));
  if (uploading || ((!body || onlyMention) && media.length === 0)) return null;
  return { body, media, blocks };
}

export const Comments: FC<{
  inputId: string;
  comments: SocialComment[];
  onSubmit: (replyTo?: string, draft?: CommentDraft) => void | boolean | Promise<void | boolean>;
  onLike: (commentId: string) => void;
  canDelete?: (commentId: string) => boolean;
  onDelete?: (commentId: string) => void;
  onFile?: (file: File) => void;
  onGifFile?: (file: File) => void;
  onPasteFile?: (file: File) => void;
  onAudioFile?: (file: File) => void;
  onSlot?: (slot: CommentSlot | null) => void;
}> = ({ inputId, comments, onSubmit, onLike, canDelete, onDelete, onPasteFile, onAudioFile, onFile, onSlot }) => {
  useLivePhoto();
  useTeamDirectory();
  const fields = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const place = useRef({ id: 'texto', offset: 0 });
  const blocksRef = useRef<Piece[]>([textPiece('texto')]);
  const recorder = useRef<MediaRecorder | null>(null);
  const live = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const dropped = useRef(false);
  const pending = useRef(false);
  const onSlotRef = useRef(onSlot);
  onSlotRef.current = onSlot;
  const [blocks, setBlocks] = useState<Piece[]>(blocksRef.current);
  const [recording, setRecording] = useState(false);
  const [panel, setPanel] = useState<'emoji' | 'sticker' | 'gif' | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [reply, setReply] = useState<{ id: string; name: string } | null>(null);
  const [reveal, setReveal] = useState<{ id: string; tick: number } | null>(null);

  function commit(next: Piece[]) {
    blocksRef.current = next;
    setBlocks(next);
  }

  function focusText(id: string, offset: number) {
    const place = () => {
      const field = fields.current[id];
      if (!field?.isConnected) return false;
      field.focus();
      const end = Math.min(Math.max(0, offset), field.value.length);
      field.setSelectionRange(end, end);
      field.style.height = 'auto';
      field.style.height = `${field.scrollHeight}px`;
      return true;
    };
    requestAnimationFrame(() => {
      if (!place()) requestAnimationFrame(place);
    });
  }

  function addMedia(media: CommentMedia) {
    if (blocksRef.current.filter((item) => item.type !== 'text').length >= 8) return;
    const textId = pieceId('texto');
    const mediaId = pieceId('peca');
    const next = insertPiece(blocksRef.current, { id: mediaId, type: media.kind, url: media.url, name: media.name }, place.current, textId);
    place.current = { id: textId, offset: 0 };
    commit(next);
    focusText(textId, 0);
    revealPiece(mediaId);
  }

  function swapMedia(from: string, to: string) {
    let swapped = false;
    commit(blocksRef.current.map((item) => {
      if (swapped || item.type === 'text' || item.url !== from) return item;
      swapped = true;
      return { ...item, url: to };
    }));
  }

  function dropMedia(url: string) {
    const target = blocksRef.current.find((item) => item.type !== 'text' && item.url === url);
    if (!target) return;
    commit(withoutPiece(blocksRef.current, target.id));
  }

  useEffect(() => {
    const slot = { add: addMedia, swap: swapMedia, drop: dropMedia };
    onSlotRef.current?.(slot);
    return () => onSlotRef.current?.(null);
  }, []);

  useEffect(() => () => {
    const media = recorder.current;
    if (media && media.state !== 'inactive') {
      media.onstop = null;
      media.ondataavailable = null;
      try { media.stop(); } catch { /* a gravação já tinha parado */ }
    }
    live.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const mention = reply ? `@${reply.name.split(' ')[0] ?? reply.name}` : '';
  const ready = draftFrom(blocks, mention);

  function clearDraft() {
    const fresh = textPiece(pieceId('texto'));
    place.current = { id: fresh.id, offset: 0 };
    commit([fresh]);
    setReply(null);
    focusText(fresh.id, 0);
  }

  function send() {
    if (pending.current) return;
    const payload = draftFrom(blocksRef.current, mention);
    if (!payload) return;
    if (payload.body.length > 2000) {
      toast.error('O comentário pode ter até 2000 caracteres.');
      return;
    }
    const parent = reply?.id;
    if (parent) setReveal({ id: parent, tick: Date.now() });
    const result = onSubmit(parent, payload);
    if (result instanceof Promise) {
      pending.current = true;
      void result.then((ok) => {
        pending.current = false;
        if (ok !== false) clearDraft();
      }).catch(() => {
        pending.current = false;
      });
      return;
    }
    if (result === false) return;
    clearDraft();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    send();
  }

  function beginReply(rootId: string, author: string) {
    const first = author.split(' ')[0] || author;
    const token = `@${first} `;
    setReply({ id: rootId, name: author });
    const next = blocksRef.current.map((item) => ({ ...item }));
    const found = [...next].reverse().find((item) => item.type === 'text');
    const host = found?.type === 'text' ? found : textPiece(pieceId('texto'));
    if (host !== found) next.push(host);
    if (!host.text.includes(token.trim())) host.text = host.text.trim() ? `${host.text.replace(/\s*$/, '')} ${token}` : token;
    place.current = { id: host.id, offset: host.text.length };
    commit(next);
    focusText(host.id, host.text.length);
  }

  function cancelReply() {
    if (reply) {
      const token = `@${reply.name.split(' ')[0] || reply.name}`;
      commit(blocksRef.current.map((item) => {
        if (item.type !== 'text') return item;
        if (item.text.startsWith(`${token} `)) return { ...item, text: item.text.slice(token.length + 1) };
        if (item.text.trim() === token) return { ...item, text: '' };
        return item;
      }));
    }
    setReply(null);
  }

  function insertEmoji(emoji: string) {
    const next = blocksRef.current.map((item) => ({ ...item }));
    const host = next.find((item) => item.id === place.current.id && item.type === 'text') ?? [...next].reverse().find((item) => item.type === 'text');
    if (!host || host.type !== 'text') return;
    const cut = Math.min(place.current.offset, host.text.length);
    host.text = host.text.slice(0, cut) + emoji + host.text.slice(cut);
    place.current = { id: host.id, offset: cut + emoji.length };
    commit(next);
    focusText(host.id, cut + emoji.length);
  }

  function onPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    if (clipboardText(event.clipboardData)) {
      pasteFieldText(event);
      return;
    }
    const data = event.clipboardData;
    const direct = [...data.files].find((file) => file.type.startsWith('image/') || file.type.startsWith('video/'));
    const file = direct ?? [...data.items].map((item) => (item.kind === 'file' ? item.getAsFile() : null)).find((item) => item && (item.type.startsWith('image/') || item.type.startsWith('video/')));
    if (!file) return;
    event.preventDefault();
    mark(event.currentTarget);
    onPasteFile?.(file);
  }

  function mark(field: HTMLTextAreaElement) {
    const id = field.dataset.block;
    if (!id) return;
    if (document.activeElement !== field && place.current.id === id) return;
    place.current = { id, offset: snapFieldCaret(field) };
  }

  function write(id: string, value: string) {
    commit(blocksRef.current.map((item) => (item.id === id && item.type === 'text' ? { ...item, text: value } : item)));
  }

  function remove(id: string) {
    const next = withoutPiece(blocksRef.current, id);
    const host = next.find((item) => item.type === 'text');
    if (host) place.current = { id: host.id, offset: host.type === 'text' ? host.text.length : 0 };
    commit(next);
    if (host) focusText(host.id, host.type === 'text' ? host.text.length : 0);
  }

  function shiftText(id: string, before: boolean, extra: string) {
    const next = blocksRef.current.map((item) => ({ ...item }));
    const index = next.findIndex((item) => item.id === id);
    if (index < 0) return;
    const textId = pieceId('texto');
    let focus = textId;
    let offset = extra.length;
    if (before) {
      const previous = next[index - 1];
      if (previous?.type === 'text') {
        if (extra === '\n') {
          const placed = enterBeside(previous.text, textRowVisible(previous.text, index - 1, next.length - 1), 'before');
          previous.text = placed.text;
          offset = placed.offset;
        } else {
          previous.text += extra;
          offset = previous.text.length;
        }
        focus = previous.id;
      } else next.splice(index, 0, textPiece(textId, extra));
    } else {
      const following = next[index + 1];
      if (following?.type === 'text') {
        if (extra === '\n') {
          const placed = enterBeside(following.text, textRowVisible(following.text, index + 1, next.length - 1), 'after');
          following.text = placed.text;
          offset = placed.offset;
        } else {
          following.text = extra + following.text;
          offset = extra.length;
        }
        focus = following.id;
      } else next.splice(index + 1, 0, textPiece(textId, extra));
    }
    place.current = { id: focus, offset };
    commit(next);
    focusText(focus, offset);
  }

  async function toggleRecord() {
    if (recorder.current && recorder.current.state === 'recording') {
      recorder.current.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) return;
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
        const cancel = dropped.current;
        dropped.current = false;
        const blob = new Blob(chunks.current, { type: media.mimeType || 'audio/webm' });
        if (cancel || blob.size < 1) return;
        onAudioFile?.(new File([blob], 'gravacao.webm', { type: blob.type || 'audio/webm' }));
      };
      recorder.current = media;
      dropped.current = false;
      media.start(200);
      setRecording(true);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      live.current = null;
      setRecording(false);
    }
  }

  function onKey(event: KeyboardEvent<HTMLTextAreaElement>, index: number) {
    const field = event.currentTarget;
    mark(field);
    const atStart = field.selectionStart === 0 && field.selectionEnd === 0;
    const atEnd = field.selectionStart === field.value.length && field.selectionEnd === field.value.length;
    if ((event.key === 'Backspace' || event.key === 'Delete') && atStart) {
      const previous = blocks[index - 1];
      if (previous && previous.type !== 'text') {
        event.preventDefault();
        remove(previous.id);
      }
    }
    if (event.key === 'Delete' && atEnd) {
      const next = blocks[index + 1];
      if (next && next.type !== 'text') {
        event.preventDefault();
        remove(next.id);
      }
    }
  }

  const simple = blocks.length === 1 && blocks[0]?.type === 'text';
  const me = actor().id;
  const threads = nestComments(comments, me, canDelete);

  function bindField(id: string, node: HTMLTextAreaElement | null, beforeMedia = false) {
    fields.current[id] = node;
    if (!node) return;
    fitComposerField(node, beforeMedia, 4000);
  }

  function textField(piece: Piece & { type: 'text' }, index: number, alone: boolean, beforeMedia = false) {
    const empty = blocks.every((item) => item.type !== 'text' || item.text === '');
    const placeholder = empty && !blocks.some((item) => item.type !== 'text') && index === blocks.findIndex((item) => item.type === 'text') ? 'Escreva um comentário…' : '';
    return (
      <div key={piece.id} data-text-field={piece.id} className={alone ? 'relative min-h-[38px] min-w-0 flex-1' : 'relative min-h-[32px] w-full'}>
        <div aria-hidden className={`pointer-events-none whitespace-pre-wrap break-words text-sm leading-5 ${alone ? 'px-1 py-2' : 'px-1 py-1'}`}>
          {piece.text ? <ComposerEmojiText text={piece.text} className="h-[1.1em] w-[1.1em]" /> : placeholder ? <span className="text-[#a8a3bd]">{placeholder}</span> : null}
        </div>
        <textarea
          ref={(node) => bindField(piece.id, node, beforeMedia)}
          id={index === blocks.findIndex((item) => item.type === 'text') ? inputId : undefined}
          data-block={piece.id}
          value={piece.text}
          rows={1}
          onChange={(event) => {
            write(piece.id, event.target.value);
            fitComposerField(event.target, beforeMedia, 4000);
            mark(event.target);
          }}
          onSelect={(event) => mark(event.currentTarget)}
          onKeyUp={(event) => mark(event.currentTarget)}
          onPaste={onPaste}
          onKeyDown={(event) => onKey(event, index)}
          placeholder={placeholder}
          className={`absolute inset-0 h-full w-full resize-none overflow-hidden border-0 bg-transparent text-sm leading-5 text-transparent outline-none placeholder:text-transparent ${alone ? 'px-1 py-2' : 'px-1 py-1'}`}
        />
      </div>
    );
  }

  function onRimKey(event: KeyboardEvent<HTMLTextAreaElement>, id: string, before: boolean) {
    if (event.key === 'Enter') {
      event.preventDefault();
      shiftText(id, before, '\n');
      return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      shiftText(id, before, event.key);
    }
  }

  function mediaPiece(piece: Exclude<Piece, { type: 'text' }>) {
    const sticker = piece.type === 'gif' || piece.type === 'sticker';
    const wide = piece.type === 'image' || piece.type === 'video' || piece.type === 'audio';
    return (
      <div key={piece.id} data-piece={piece.id} className={sticker ? 'relative h-24 w-24 shrink-0' : wide ? 'relative w-full' : 'relative w-full max-w-full'}>
        <EdgeCarets onKey={(event, before) => onRimKey(event, piece.id, before)} onPaste={(event, before) => {
          const text = pastedTopics(event.clipboardData);
          if (!text) return;
          event.preventDefault();
          shiftText(piece.id, before, text);
        }} />
        {piece.type === 'audio' ? <WaveAudio url={piece.url} onRemove={() => remove(piece.id)} /> : null}
        {piece.type === 'video' ? <FrameVideo src={piece.url} /> : null}
        {piece.type === 'image' ? <FeedPhoto src={piece.url} alt="Foto" className="rounded-xl" /> : null}
        {sticker ? <img src={piece.url} alt="" className="h-24 w-24 rounded-xl bg-[#F5F1FF] object-contain" /> : null}
        {piece.type === 'document' ? <span className="inline-flex max-w-full items-center gap-1 rounded-xl bg-white px-2 py-1 pr-7 text-xs text-[#4a4560]"><FileText className="h-3.5 w-3.5" />{piece.name || 'Arquivo'}</span> : null}
        {piece.type === 'audio' ? null : (
          <button type="button" aria-label="Remover anexo" className="absolute right-2 top-2 z-20 rounded-full bg-card p-0.5" onClick={() => remove(piece.id)}><X className="h-3 w-3" /></button>
        )}
      </div>
    );
  }

  function discardRecording() {
    dropped.current = true;
    if (recorder.current && recorder.current.state === 'recording') recorder.current.stop();
    else setRecording(false);
  }

  function gapField(piece: Extract<Piece, { type: 'text' }>, index: number) {
    const last = index === blocks.length - 1;
    return (
      <div key={piece.id} data-text-field={piece.id} className="relative w-full" style={{ height: breakHeight(piece.text, last) }}>
        <div aria-hidden className="pointer-events-none whitespace-pre-wrap break-words text-sm leading-5">
          {piece.text.replace(/\n/g, '') ? <ComposerEmojiText text={piece.text} className="h-[1.1em] w-[1.1em]" /> : null}
        </div>
        <textarea
          ref={(node) => { fields.current[piece.id] = node; }}
          data-block={piece.id}
          value={piece.text}
          rows={1}
          onChange={(event) => { write(piece.id, event.target.value); mark(event.target); }}
          onSelect={(event) => mark(event.currentTarget)}
          onKeyUp={(event) => mark(event.currentTarget)}
          onPaste={onPaste}
          onKeyDown={(event) => onKey(event, index)}
          className="absolute inset-0 h-full w-full resize-none overflow-hidden border-0 bg-transparent p-0 text-transparent caret-[#1f1b2e] outline-none"
        />
      </div>
    );
  }

  function composerNodes() {
    const nodes: ReactNode[] = [];
    let pack: Array<{ piece: Exclude<Piece, { type: 'text' }>; gap?: Extract<Piece, { type: 'text' }>; gapIndex?: number }> = [];
    const flush = () => {
      if (!pack.length) return;
      const items = pack;
      pack = [];
      nodes.push(
        <div key={items.map((item) => item.piece.id).join('-')} className="flex w-full flex-wrap items-end gap-2">
          {items.map((item) => (
            <span key={item.piece.id} className="inline-flex items-end">
              {mediaPiece(item.piece)}
              {item.gap ? (
                <textarea
                  ref={(node) => { fields.current[item.gap!.id] = node; }}
                  data-block={item.gap.id}
                  value={item.gap.text}
                  rows={1}
                  aria-label="Quebrar linha"
                  onChange={(event) => { write(item.gap!.id, event.target.value); mark(event.target); }}
                  onSelect={(event) => mark(event.currentTarget)}
                  onKeyUp={(event) => mark(event.currentTarget)}
                  onPaste={onPaste}
                  onKeyDown={(event) => onKey(event, item.gapIndex ?? 0)}
                  className="h-24 w-3 shrink-0 resize-none overflow-hidden border-0 bg-transparent p-0 text-transparent caret-[#1f1b2e] outline-none"
                />
              ) : null}
            </span>
          ))}
        </div>,
      );
    };
    blocks.forEach((piece, index) => {
      if (piece.type === 'text') {
        if (onlyNewlines(piece.text)) {
          flush();
          nodes.push(gapField(piece, index));
          return;
        }
        const keep = piece.text.length > 0 || index === blocks.length - 1;
        if (!keep) {
          if (pack.length) {
            pack[pack.length - 1].gap = piece;
            pack[pack.length - 1].gapIndex = index;
          }
          return;
        }
        flush();
        const next = blocks[index + 1];
        nodes.push(textField(piece, index, false, Boolean(next && next.type !== 'text')));
        return;
      }
      if (piece.type === 'gif' || piece.type === 'sticker') {
        pack.push({ piece });
        return;
      }
      flush();
      nodes.push(mediaPiece(piece));
    });
    flush();
    return nodes;
  }

  function pickFiles(accept: string) {
    const input = document.getElementById(`${inputId}-arquivo`);
    if (!(input instanceof HTMLInputElement)) return;
    input.accept = accept;
    input.click();
  }

  const fileChoice = 'flex h-[42px] w-full items-center gap-3 rounded-full bg-white px-4 text-left text-[13.5px] font-semibold text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff] hover:bg-[#f6f3ff] hover:text-[#4f33b8]';

  const tools = (
    <div className="relative flex shrink-0 items-center gap-0.5">
      <button type="button" data-comment-tool aria-label="Adicionar conteúdo" aria-expanded={addOpen} onMouseDown={() => { const id = place.current.id; const field = fields.current[id]; if (field) mark(field); }} onClick={() => { setAddOpen((open) => !open); setPanel(null); }} className={commentTool(addOpen)}><Plus className="h-[19px] w-[19px]" strokeWidth={2} /></button>
      {addOpen ? (
        <div role="menu" aria-label="Adicionar conteúdo" className="absolute bottom-12 left-0 z-30 flex w-[220px] flex-col gap-[7px] rounded-[22px] bg-white p-3 shadow-[0_8px_20px_rgba(31,27,46,0.08),0_0_0_1px_#ece8f4]">
          <button type="button" role="menuitem" className={fileChoice} onClick={() => { setAddOpen(false); setPanel('emoji'); }}><Smile className="h-[18px] w-[18px] shrink-0 text-[#7c5cf5]" />Emojis</button>
          <button type="button" role="menuitem" className={fileChoice} onClick={() => { setAddOpen(false); setPanel('sticker'); }}><Sticker className="h-[18px] w-[18px] shrink-0 text-[#7c5cf5]" />Figurinhas</button>
          <button type="button" role="menuitem" className={fileChoice} onClick={() => { setAddOpen(false); setPanel('gif'); }}><ImagePlay className="h-[18px] w-[18px] shrink-0 text-[#7c5cf5]" />GIFs</button>
          <button type="button" role="menuitem" className={fileChoice} onClick={() => { setAddOpen(false); pickFiles('image/jpeg,image/png,image/webp,image/gif'); }}><ImagePlus className="h-[18px] w-[18px] shrink-0 text-[#7c5cf5]" />Foto</button>
          <button type="button" role="menuitem" className={fileChoice} onClick={() => { setAddOpen(false); pickFiles('video/*'); }}><Video className="h-[18px] w-[18px] shrink-0 text-[#7c5cf5]" />Vídeo</button>
          <button type="button" role="menuitem" className={fileChoice} onClick={() => { setAddOpen(false); pickFiles('audio/*'); }}><AudioLines className="h-[18px] w-[18px] shrink-0 text-[#7c5cf5]" />Áudio</button>
          <button type="button" role="menuitem" className={fileChoice} onClick={() => { setAddOpen(false); pickFiles('.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt'); }}><FileText className="h-[18px] w-[18px] shrink-0 text-[#7c5cf5]" />Documento</button>
        </div>
      ) : null}
    </div>
  );

  const sendButtons = (
    <>
      <button type="button" aria-label={recording ? 'Parar gravação' : 'Gravar áudio'} aria-pressed={recording} onClick={() => void toggleRecord()} className={recording ? 'grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full bg-[#DB2777] text-white' : commentTool(false)}>
        <Mic className="h-[19px] w-[19px]" strokeWidth={2} />
      </button>
      <button type="submit" aria-label={blocks.some((item) => item.type !== 'text' && item.url.startsWith('blob:')) ? 'Enviando' : 'Enviar'} disabled={!ready} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#6644e0] text-white shadow-none hover:bg-[#4f33b8] disabled:cursor-not-allowed disabled:bg-[#d9ccff]">
        <Send className="h-[18px] w-[18px]" strokeWidth={2.2} />
      </button>
    </>
  );

  return (
    <div className="mt-3 border-t border-border pt-3">
      <CommentThread comments={threads} reveal={reveal} onLike={onLike} onDelete={(id) => onDelete?.(id)} onReply={beginReply} />
      <form data-comment-chat onSubmit={submit} className="mt-2">
        {reply ? <ReplyChip name={reply.name} onCancel={cancelReply} /> : null}
        <label className="sr-only" htmlFor={inputId}>Comentário</label>
        <input type="file" multiple className="hidden" id={`${inputId}-arquivo`} accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt" onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ''; files.forEach((file) => onFile?.(file)); }} />
        {recording ? (
          <div className="flex flex-col gap-2">
            <RecordingBar onDiscard={discardRecording} onStop={() => void toggleRecord()} />
            <div className="flex items-center justify-end gap-1">{sendButtons}</div>
          </div>
        ) : (
        <div className={`bg-[#f6f5fa] transition focus-within:border-[#9b82ff] focus-within:bg-white focus-within:shadow-[0_8px_22px_-12px_rgba(102,68,224,0.45)] ${simple ? 'flex items-center gap-1 rounded-full border-[1.5px] border-transparent py-[5px] pr-1.5 pl-1.5' : 'rounded-[22px] border-[1.5px] border-transparent px-2 py-2'}`}>
          {simple ? (
            <>
              {tools}
              <span className="mx-1.5 h-[22px] w-px shrink-0 bg-[#e8e4f4]" />
              {blocks[0]?.type === 'text' ? textField(blocks[0], 0, true) : null}
              {sendButtons}
            </>
          ) : (
            <>
              <div className="flex flex-col gap-1.5 px-1">
                {composerNodes()}
              </div>
              <div className="mt-1 flex items-center gap-1">
                {tools}
                <span className="flex-1" />
                {sendButtons}
              </div>
            </>
          )}
        </div>
        )}
        <ComposerExtras hideTrigger panel={panel} onPanel={setPanel} onEmoji={insertEmoji} onSticker={(url) => addMedia({ kind: 'sticker', url })} onGif={(url) => addMedia({ kind: 'gif', url })} />
      </form>
    </div>
  );
};

function commentTool(on: boolean) {
  return `grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full transition ${on ? 'bg-[#6644e0] text-white shadow-none' : 'bg-transparent text-[#6b6682] hover:bg-white hover:text-[#6644e0] hover:shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff]'}`;
}

function nestComments(comments: SocialComment[], me: string, canDelete?: (id: string) => boolean): ThreadComment[] {
  const rootOf = (comment: SocialComment) => {
    let current = comment;
    const seen = new Set<string>();
    while (current.replyTo && !seen.has(current.id)) {
      seen.add(current.id);
      const parent = comments.find((item) => item.id === current.replyTo);
      if (!parent) break;
      current = parent;
    }
    return current.id;
  };
  const map = (comment: SocialComment, replies: ThreadComment[]): ThreadComment => ({
    id: comment.id,
    author: comment.author,
    avatar: shownAvatar(comment.authorId, comment.author, comment.avatar),
    body: comment.body,
    blocks: comment.blocks,
    ...commentClock(comment.time, comment.createdAt),
    likes: comment.likes,
    liked: comment.liked,
    media: commentMediaList(comment.media),
    canDelete: Boolean(canDelete?.(comment.id)),
    saveStickers: comment.authorId !== me,
    replies,
  });
  return comments.filter((comment) => rootOf(comment) === comment.id).map((comment) => map(comment, comments.filter((item) => item.id !== comment.id && rootOf(item) === comment.id).map((item) => map(item, []))));
}
