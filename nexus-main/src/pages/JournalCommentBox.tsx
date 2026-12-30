import { ComposerEmojiText } from '@/components/Emoji';
import { ImageCrop } from '@/components/journal/ImageCrop';
import { AudioTrim } from '@/components/social/AudioTrim';
import { ComposerExtras } from '@/components/social/ComposerExtras';
import { FeedPhoto, FrameVideo } from '@/components/social/PhotoGallery';
import { WaveAudio } from '@/components/social/WaveAudio';
import { type JournalCommentBlock, type JournalCommentMedia } from '@/data/journal';
import { EdgeCarets } from '@/components/social/EdgeCarets';
import { RecordingBar } from '@/components/social/RecordingBar';
import { breakHeight, enterBeside, fitComposerField, onlyNewlines, revealPiece, textRowVisible } from '@/components/social/composerBreak';
import { pasteFieldText, pastedTopics } from '@/lib/fieldPaste';
import { classifyFile, uploadMedia } from '@/lib/feed';
import { generateId } from '@/lib/utils';
import { AudioLines, FileText, ImagePlay, ImagePlus, Mic, Plus, Send, Smile, Sticker, Video, X } from 'lucide-react';
import { useEffect, useRef, useState, type ClipboardEvent, type FC, type KeyboardEvent, type ReactNode } from 'react';
import { toast } from 'sonner';

type Piece =
  | { id: string; type: 'text'; text: string }
  | { id: string; type: JournalCommentMedia['kind']; url: string; name?: string };

function textPiece(text = ''): Extract<Piece, { type: 'text' }> {
  return { id: generateId(), type: 'text', text };
}

function commentTool(on: boolean) {
  return `grid h-8 w-8 shrink-0 place-items-center rounded-full transition ${on ? 'bg-[#6644e0] text-white shadow-none' : 'bg-transparent text-[#6b6682] hover:bg-white hover:text-[#6644e0] hover:shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff]'}`;
}

function blocksOf(pieces: Piece[]): JournalCommentBlock[] {
  const blocks: JournalCommentBlock[] = [];
  const hasFile = pieces.some((piece) => piece.type !== 'text' && Boolean(piece.url) && !piece.url.startsWith('blob:'));
  pieces.forEach((piece) => {
    if (piece.type === 'text') {
      if (piece.text.trim() || (hasFile && onlyNewlines(piece.text))) blocks.push({ type: 'text', text: piece.text });
      return;
    }
    if (!piece.url || piece.url.startsWith('blob:')) return;
    blocks.push({ type: piece.type, url: piece.url, ...(piece.name ? { name: piece.name } : {}) });
  });
  return blocks;
}

export const JournalCommentBox: FC<{
  seed: string;
  seedTick: number;
  placeholder: string;
  label: string;
  mention?: string;
  onSend: (blocks: JournalCommentBlock[]) => void | boolean | Promise<void>;
}> = ({ seed, seedTick, placeholder, label, mention, onSend }) => {
  const [pieces, setPieces] = useState<Piece[]>([textPiece(seed)]);
  const [recording, setRecording] = useState(false);
  const [crops, setCrops] = useState<File[]>([]);
  const [audioQueue, setAudioQueue] = useState<File[]>([]);
  const audioFile = audioQueue[0] ?? null;
  const [panel, setPanel] = useState<'emoji' | 'sticker' | 'gif' | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const sending = useRef(false);
  const uploads = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const caret = useRef({ id: '', start: 0, end: 0 });
  const afterInsert = useRef('');
  const fields = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const dropped = useRef(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const live = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const busy = pieces.some((piece) => piece.type !== 'text' && piece.url.startsWith('blob:'));
  const written = pieces.filter((piece): piece is Extract<Piece, { type: 'text' }> => piece.type === 'text').map((piece) => piece.text).join('');
  const files = pieces.filter((piece) => piece.type !== 'text');
  const stacked = files.length > 0 || written.includes('\n');
  const held = Boolean(mention && written.trim() === mention && files.length === 0);

  useEffect(() => {
    const next = textPiece(seed);
    caret.current = { id: next.id, start: seed.length, end: seed.length };
    setPieces([next]);
  }, [seed, seedTick]);

  useEffect(() => {
    if (!stacked) return;
    const id = caret.current.id;
    if (id) focusPiece(id, caret.current.end);
    revealComposer();
  }, [stacked]);

  useEffect(() => {
    if (progress === null) return;
    revealComposer();
  }, [progress]);

  useEffect(() => () => {
    const rec = recorder.current;
    if (rec && rec.state !== 'inactive') {
      rec.onstop = null;
      rec.ondataavailable = null;
      try { rec.stop(); } catch { /* a gravação já tinha parado */ }
    }
    live.current?.getTracks().forEach((track) => track.stop());
  }, []);

  function remember(id: string, node: HTMLTextAreaElement) {
    caret.current = { id, start: node.selectionStart ?? 0, end: node.selectionEnd ?? 0 };
  }

  function host(list: Piece[]) {
    const saved = caret.current;
    const index = list.findIndex((piece) => piece.type === 'text' && piece.id === saved.id);
    if (index >= 0) return { index, start: saved.start, end: saved.end };
    let last = -1;
    for (let index = list.length - 1; index >= 0; index -= 1) {
      if (list[index]?.type === 'text') {
        last = index;
        break;
      }
    }
    const row = last >= 0 ? list[last] : undefined;
    const text = row && row.type === 'text' ? row.text : '';
    return { index: Math.max(0, last), start: text.length, end: text.length };
  }

  function insert(piece: Piece) {
    const next = textPiece();
    setPieces((current) => {
      if (current.filter((item) => item.type !== 'text').length >= 8) {
        toast.error('Dá para enviar até 8 arquivos.');
        return current;
      }
      const place = host(current);
      const row = current[place.index];
      if (!row || row.type !== 'text') {
        caret.current = { id: next.id, start: 0, end: 0 };
        afterInsert.current = next.id;
        return [...current, piece, next];
      }
      const before = row.text.slice(0, place.start);
      next.text = row.text.slice(place.end);
      caret.current = { id: next.id, start: 0, end: 0 };
      afterInsert.current = next.id;
      const copy = [...current];
      copy.splice(place.index, 1, { ...row, text: before }, piece, next);
      return copy;
    });
    if (piece.type !== 'text') {
      revealPiece(piece.id);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (afterInsert.current) focusPiece(afterInsert.current, 0);
      }));
    }
  }

  function updateText(id: string, text: string) {
    const next = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    setPieces((current) => current.map((piece) => (piece.id === id && piece.type === 'text' ? { ...piece, text: next } : piece)));
  }

  function drop(id: string) {
    setPieces((current) => {
      const next = current.filter((piece) => piece.id !== id);
      const merged: Piece[] = [];
      next.forEach((piece) => {
        const last = merged[merged.length - 1];
        if (piece.type === 'text' && last?.type === 'text') {
          last.text += piece.text;
          return;
        }
        merged.push(piece);
      });
      if (!merged.some((piece) => piece.type === 'text')) merged.push(textPiece());
      return merged.length ? merged : [textPiece()];
    });
  }

  async function placeFile(file: File, kind: JournalCommentMedia['kind'], name = file.name) {
    const local = URL.createObjectURL(file);
    const id = generateId();
    insert({ id, type: kind, url: local, name });
    uploads.current += 1;
    setProgress(0);
    revealComposer();
    try {
      const uploaded = await uploadMedia(file, (ratio) => setProgress(ratio));
      setPieces((current) => current.map((piece) => (piece.id === id && piece.type !== 'text' ? { ...piece, url: uploaded.url, name: uploaded.name || piece.name } : piece)));
    } catch {
      drop(id);
      toast.error('Não foi possível enviar o arquivo.');
    } finally {
      uploads.current = Math.max(0, uploads.current - 1);
      if (uploads.current === 0) setProgress(null);
    }
  }

  function focusPiece(id: string, offset: number) {
    const place = () => {
      const node = fields.current[id];
      if (!node?.isConnected) return false;
      node.focus();
      const end = Math.min(Math.max(0, offset), node.value.length);
      node.setSelectionRange(end, end);
      node.style.height = 'auto';
      node.style.height = `${node.scrollHeight}px`;
      return true;
    };
    requestAnimationFrame(() => {
      if (!place()) requestAnimationFrame(place);
    });
  }

  function shiftText(id: string, before: boolean, extra: string) {
    setPieces((current) => {
      const next = current.map((item) => ({ ...item }));
      const index = next.findIndex((item) => item.id === id);
      if (index < 0) return current;
      const created = textPiece(extra);
      let focus = created.id;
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
        } else next.splice(index, 0, created);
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
        } else next.splice(index + 1, 0, created);
      }
      caret.current = { id: focus, start: offset, end: offset };
      focusPiece(focus, offset);
      return next;
    });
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

  async function addFile(file: File) {
    const kind = classifyFile(file);
    if (kind === 'audio') {
      if (file.size > 80 * 1024 * 1024) {
        toast.error('O áudio passa de 80 MB.');
        return;
      }
      setAudioQueue((current) => [...current, file].slice(0, 8));
      return;
    }
    if (kind === 'video' && file.size > 200 * 1024 * 1024) {
      toast.error('O vídeo passa de 200 MB.');
      return;
    }
    await placeFile(file, kind);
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
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      rec.ondataavailable = (event) => { if (event.data.size > 0) chunks.current.push(event.data); };
      rec.onstop = () => {
        stream?.getTracks().forEach((track) => track.stop());
        live.current = null;
        setRecording(false);
        recorder.current = null;
        const cancel = dropped.current;
        dropped.current = false;
        const blob = new Blob(chunks.current, { type: rec.mimeType || 'audio/webm' });
        if (cancel || blob.size < 1) return;
        void addFile(new File([blob], 'gravacao.webm', { type: blob.type || 'audio/webm' }));
      };
      recorder.current = rec;
      dropped.current = false;
      rec.start(200);
      setRecording(true);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      live.current = null;
      setRecording(false);
      toast.error('Não foi possível gravar o áudio.');
    }
  }

  function revealComposer() {
    requestAnimationFrame(() => {
      boxRef.current?.scrollIntoView({ block: 'end', inline: 'nearest' });
    });
  }

  function resetDraft() {
    const fresh = textPiece();
    caret.current = { id: fresh.id, start: 0, end: 0 };
    setPieces([fresh]);
    setPanel(null);
    focusPiece(fresh.id, 0);
    revealComposer();
  }

  function send() {
    const blocks = blocksOf(pieces);
    if (!blocks.length || busy || held || pending || sending.current) return;
    const text = blocks.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n');
    if (text.trim().length > 2000) {
      toast.error('O comentário pode ter até 2000 caracteres.');
      return;
    }
    const result = onSend(blocks);
    if (result instanceof Promise) {
      sending.current = true;
      setPending(true);
      void result.then(() => resetDraft()).catch(() => undefined).finally(() => { sending.current = false; setPending(false); });
      return;
    }
    if (result === false) return;
    resetDraft();
  }

  function pickFiles(accept: string) {
    const input = fileRef.current;
    if (!input) return;
    input.accept = accept;
    input.click();
  }

  const fileChoice = 'flex h-[42px] w-full items-center gap-3 rounded-full bg-white px-4 text-left text-[13.5px] font-semibold text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff] hover:bg-[#f6f3ff] hover:text-[#4f33b8]';

  const tools = (
    <div className="relative flex shrink-0 items-center">
      <button type="button" aria-label="Adicionar conteúdo" aria-expanded={addOpen} onClick={() => { setAddOpen((open) => !open); setPanel(null); }} className={commentTool(addOpen)}><Plus className="h-[17px] w-[17px]" strokeWidth={2} /></button>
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

  function field(piece: Extract<Piece, { type: 'text' }>, roomy: boolean, beforeMedia = false) {
    const showPlaceholder = !written.trim() && files.length === 0;
    return (
      <div key={piece.id} data-text-field={piece.id} className={`relative ${roomy ? 'min-h-[24px] w-full shrink-0' : 'min-h-[32px] min-w-0 flex-1'}`}>
        <div aria-hidden className={`pointer-events-none whitespace-pre-wrap break-words px-1 text-sm leading-5 text-[#1f1b2e] ${roomy ? 'py-1' : 'py-1.5'}`}>
          {piece.text ? <ComposerEmojiText text={piece.text} className="h-[1.1em] w-[1.1em]" /> : showPlaceholder ? <span className="text-[#a8a3bd]">{placeholder}</span> : null}
        </div>
        <textarea
          ref={(node) => { fields.current[piece.id] = node; if (node) fitComposerField(node, beforeMedia, 2000); }}
          value={piece.text}
          rows={1}
          placeholder={showPlaceholder ? placeholder : ''}
          onChange={(event) => {
            updateText(piece.id, event.target.value);
            remember(piece.id, event.target);
            fitComposerField(event.target, beforeMedia, 2000);
          }}
          onFocus={(event) => remember(piece.id, event.currentTarget)}
          onSelect={(event) => remember(piece.id, event.currentTarget)}
          onKeyDown={(event) => {
            remember(piece.id, event.currentTarget);
            if (event.key !== 'Enter') return;
            const start = event.currentTarget.selectionStart ?? 0;
            caret.current = { id: piece.id, start: start + 1, end: start + 1 };
            revealComposer();
          }}
          onPaste={(event: ClipboardEvent<HTMLTextAreaElement>) => { pasteFieldText(event); }}
          className={`absolute inset-0 h-full w-full resize-none overflow-hidden border-0 bg-transparent px-1 text-sm leading-5 text-transparent outline-none placeholder:text-transparent ${roomy ? 'py-1' : 'py-1.5'}`}
        />
      </div>
    );
  }

  function chip(piece: Exclude<Piece, { type: 'text' }>) {
    const sticker = piece.type === 'gif' || piece.type === 'sticker';
    return (
      <div key={piece.id} data-piece={piece.id} className={sticker ? 'relative h-24 w-24 shrink-0' : 'relative block w-full max-w-full'}>
        <EdgeCarets onKey={(event, before) => onRimKey(event, piece.id, before)} onPaste={(event, before) => {
          const text = pastedTopics(event.clipboardData);
          if (!text) return;
          event.preventDefault();
          shiftText(piece.id, before, text);
        }} />
        {piece.type === 'audio' ? <WaveAudio url={piece.url} onRemove={() => drop(piece.id)} /> : null}
        {piece.type === 'video' ? <FrameVideo src={piece.url} /> : null}
        {piece.type === 'image' ? <FeedPhoto src={piece.url} alt="Foto" className="rounded-xl" /> : null}
        {sticker ? <img src={piece.url} alt="" className="h-24 w-24 rounded-xl bg-[#F5F1FF] object-contain" /> : null}
        {piece.type === 'document' ? (
          <div className="flex w-full items-center justify-between rounded-xl border border-border bg-white px-3 py-2 text-sm">
            <span className="flex min-w-0 items-center gap-2"><FileText className="h-4 w-4 shrink-0 text-primary" /><span className="min-w-0 truncate">{piece.name || 'Arquivo'}</span></span>
            <button type="button" aria-label="Remover documento" className="relative z-20" onClick={() => drop(piece.id)}><X className="h-4 w-4" /></button>
          </div>
        ) : null}
        {piece.type === 'audio' || piece.type === 'document' ? null : <button type="button" aria-label="Remover arquivo" className="absolute right-1 top-1 z-20 grid h-5 w-5 place-items-center rounded-full bg-white text-[#1f1b2e]" onClick={() => drop(piece.id)}><X className="h-3 w-3" /></button>}
      </div>
    );
  }

  function stickerGap(piece: Extract<Piece, { type: 'text' }>) {
    return (
      <textarea
        key={piece.id}
        ref={(node) => { fields.current[piece.id] = node; }}
        value={piece.text}
        rows={1}
        aria-label="Quebrar linha"
        onChange={(event) => { updateText(piece.id, event.target.value); remember(piece.id, event.target); }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          updateText(piece.id, '\n');
          caret.current = { id: piece.id, start: 1, end: 1 };
          focusPiece(piece.id, 1);
        }}
        onFocus={(event) => remember(piece.id, event.currentTarget)}
        onSelect={(event) => remember(piece.id, event.currentTarget)}
        onPaste={(event) => { pasteFieldText(event); }}
        className="h-24 w-3 shrink-0 resize-none overflow-hidden border-0 bg-transparent p-0 text-transparent caret-[#1f1b2e] outline-none"
      />
    );
  }

  function composerNodes() {
    const nodes: ReactNode[] = [];
    let pack: Array<{ piece: Exclude<Piece, { type: 'text' }>; gap?: Extract<Piece, { type: 'text' }> }> = [];
    const flush = () => {
      if (!pack.length) return;
      const items = pack;
      pack = [];
      nodes.push(
        <div key={items.map((item) => item.piece.id).join('-')} className="flex w-full flex-wrap items-end gap-2">
          {items.map((item) => (
            <span key={item.piece.id} className="inline-flex items-end">
              {chip(item.piece)}
              {item.gap ? stickerGap(item.gap) : null}
            </span>
          ))}
        </div>,
      );
    };
    pieces.forEach((piece, index) => {
      if (piece.type === 'text') {
        if (onlyNewlines(piece.text)) {
          flush();
          const last = index === pieces.length - 1;
          if (last) {
            nodes.push(field(piece, true, false));
            return;
          }
          const breaks = piece.text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').match(/\n/g)?.length ?? 0;
          const wrapOnly = breaks <= 1;
          nodes.push(
            <div key={piece.id} className={`relative w-full ${wrapOnly ? '-my-2' : ''}`} style={{ height: wrapOnly ? 0 : breakHeight(piece.text, last) }}>
              <textarea
                ref={(node) => { fields.current[piece.id] = node; }}
                value={piece.text}
                rows={1}
                onChange={(event) => { updateText(piece.id, event.target.value); remember(piece.id, event.target); }}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return;
                  event.preventDefault();
                  const next = `${piece.text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')}\n`;
                  updateText(piece.id, next);
                  caret.current = { id: piece.id, start: next.length, end: next.length };
                  focusPiece(piece.id, next.length);
                }}
                onFocus={(event) => remember(piece.id, event.currentTarget)}
                onSelect={(event) => remember(piece.id, event.currentTarget)}
                onPaste={(event) => { pasteFieldText(event); }}
                className="absolute inset-0 h-full w-full resize-none overflow-hidden border-0 bg-transparent p-0 text-transparent caret-[#1f1b2e] outline-none"
              />
            </div>,
          );
          return;
        }
        const keep = piece.text.length > 0 || index === pieces.length - 1;
        if (!keep) {
          if (pack.length) pack[pack.length - 1].gap = piece;
          return;
        }
        flush();
        const next = pieces[index + 1];
        nodes.push(field(piece, true, Boolean(next && next.type !== 'text')));
        return;
      }
      if (piece.type === 'gif' || piece.type === 'sticker') {
        pack.push({ piece });
        return;
      }
      flush();
      nodes.push(chip(piece));
    });
    flush();
    return nodes;
  }

  return (
    <div ref={boxRef} className="mt-2" data-reply-box>
      <input ref={fileRef} type="file" multiple accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.txt" className="hidden" onChange={(event) => {
        const picked = [...(event.target.files ?? [])];
        event.target.value = '';
        const photos = picked.filter((file) => (file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name)) && file.type !== 'image/gif' && !file.name.toLowerCase().endsWith('.gif'));
        picked.filter((file) => !photos.includes(file)).forEach((file) => void addFile(file));
        if (photos.length) setCrops((current) => [...current, ...photos]);
      }} />
      {recording ? (
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <RecordingBar onDiscard={() => { dropped.current = true; if (recorder.current && recorder.current.state === 'recording') recorder.current.stop(); else setRecording(false); }} onStop={() => void toggleRecord()} />
          </div>
          <button type="button" aria-label="Parar gravação" aria-pressed onClick={() => void toggleRecord()} className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#e5484d] text-white"><Mic className="h-[17px] w-[17px]" strokeWidth={2} /></button>
        </div>
      ) : null}
      <div className={`${recording ? 'hidden' : ''} border-[1.5px] border-transparent bg-[#f6f5fa] py-1 pr-1.5 pl-1.5 transition focus-within:border-[#9b82ff] focus-within:bg-white focus-within:shadow-[0_8px_22px_-12px_rgba(102,68,224,0.45)] ${stacked ? 'flex flex-col gap-1.5 rounded-[22px]' : 'flex items-center gap-1 rounded-full'}`}>
        {stacked ? composerNodes() : null}
        <div className={`flex items-center gap-1 ${stacked ? '' : 'min-w-0 flex-1'}`}>
          <div className="flex shrink-0 items-center gap-0.5">{tools}</div>
          {stacked ? <span className="flex-1" /> : <span className="mx-1.5 h-[22px] w-px shrink-0 bg-[#e8e4f4]" />}
          {stacked ? null : pieces.filter((piece): piece is Extract<Piece, { type: 'text' }> => piece.type === 'text').slice(0, 1).map((piece) => field(piece, false))}
          <button type="button" aria-label={recording ? 'Parar gravação' : 'Gravar áudio'} aria-pressed={recording} onClick={() => void toggleRecord()} className={recording ? 'grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#DB2777] text-white' : commentTool(false)}><Mic className="h-[17px] w-[17px]" strokeWidth={2} /></button>
          <button type="button" aria-label={label} disabled={busy || held || pending || blocksOf(pieces).length === 0} onClick={send} className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#6644e0] text-white shadow-none hover:bg-[#4f33b8] disabled:cursor-not-allowed disabled:bg-[#d9ccff]"><Send className="h-4 w-4" strokeWidth={2.2} /></button>
        </div>
      </div>
      {progress !== null ? (
        <div className="mt-2" data-upload-progress>
          <p className="mb-1 text-xs text-[#8a85a0]">{progress <= 0 ? 'Preparando...' : `Enviando ${Math.round(progress * 100)}%`}</p>
          <div className="h-1 overflow-hidden rounded-full bg-[#ece6ff]"><div className="h-full bg-[#6644e0]" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
        </div>
      ) : null}
      <ComposerExtras
        hideTrigger
        panel={panel}
        onPanel={setPanel}
        onEmoji={(emoji) => {
          const place = host(pieces);
          const row = pieces[place.index];
          if (!row || row.type !== 'text') return;
          const next = `${row.text.slice(0, place.start)}${emoji}${row.text.slice(place.end)}`;
          updateText(row.id, next);
          caret.current = { id: row.id, start: place.start + emoji.length, end: place.start + emoji.length };
          focusPiece(row.id, place.start + emoji.length);
        }}
        onSticker={(url) => insert({ id: generateId(), type: 'sticker', url, name: 'Figurinha' })}
        onGif={(url) => insert({ id: generateId(), type: 'gif', url, name: 'GIF' })}
      />
      {audioFile ? (
        <AudioTrim
          file={audioFile}
          onCancel={() => setAudioQueue((current) => current.slice(1))}
          onConfirm={(ready) => { setAudioQueue((current) => current.slice(1)); void placeFile(ready, 'audio', 'Áudio'); }}
        />
      ) : null}
      {crops[0] ? (
        <ImageCrop
          file={crops[0]}
          onCancel={() => setCrops((current) => current.slice(1))}
          onConfirm={(file) => { void addFile(file); setCrops((current) => current.slice(1)); }}
        />
      ) : null}
    </div>
  );
};
