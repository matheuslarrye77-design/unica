import { ComposerEmojiText, EmojiText } from '@/components/Emoji';
import { ImageCrop } from '@/components/journal/ImageCrop';
import { FeedPhoto } from '@/components/social/PhotoGallery';
import { fitComposerField } from '@/components/social/composerBreak';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { clipboardText, pasteFieldText } from '@/lib/fieldPaste';
import { classifyFile, uploadMedia } from '@/lib/feed';
import { submitFeedback, type FeedbackItem, type SuggestionAttachment, type SuggestionBlock } from '@/lib/institution';
import { Eye, ImagePlus, MessageSquare, Send, X } from 'lucide-react';
import { useRef, useState, type ClipboardEvent, type FC } from 'react';
import { toast } from 'sonner';

const MESSAGE_LIMIT = 10000;

const destinations: { id: FeedbackItem['destination']; label: string }[] = [
  { id: 'lideranca', label: 'Gestão' },
  { id: 'plataforma', label: 'Suporte da plataforma' },
];

const types: { id: FeedbackItem['type']; label: string }[] = [
  { id: 'feedback', label: 'Feedback' },
  { id: 'sugestao', label: 'Sugestão de melhoria' },
];

const field = 'w-full rounded-[14px] border-[1.5px] border-transparent bg-[#f6f5fa] px-3 text-sm outline-none transition focus:border-[#9b82ff] focus:bg-white';

type Piece =
  | { id: string; type: 'text'; text: string }
  | { id: string; type: 'image'; url: string; name?: string };

function textPiece(text = ''): Extract<Piece, { type: 'text' }> {
  return { id: `texto-${Date.now()}-${Math.random().toString(16).slice(2)}`, type: 'text', text };
}

function blocksOf(pieces: Piece[]): SuggestionBlock[] {
  const blocks: SuggestionBlock[] = [];
  pieces.forEach((piece) => {
    if (piece.type === 'text') {
      if (piece.text) blocks.push({ type: 'text', text: piece.text });
      return;
    }
    if (!piece.url || piece.url.startsWith('blob:')) return;
    blocks.push({ type: 'image', url: piece.url, ...(piece.name ? { name: piece.name } : {}) });
  });
  return blocks;
}

function imagesOf(pieces: Piece[]): SuggestionAttachment[] {
  return pieces.flatMap((piece) => (piece.type === 'image' && piece.url && !piece.url.startsWith('blob:') ? [{ kind: 'image' as const, url: piece.url, name: piece.name }] : []));
}

function messageOf(pieces: Piece[]) {
  return pieces.flatMap((piece) => (piece.type === 'text' ? [piece.text] : [])).join('\n').trim();
}

export const FeedbackDialog: FC<{ open: boolean; onOpenChange: (open: boolean) => void; onCreated?: (item: FeedbackItem) => void }> = ({ open, onOpenChange, onCreated }) => {
  const [destination, setDestination] = useState<FeedbackItem['destination']>('lideranca');
  const [type, setType] = useState<FeedbackItem['type']>('sugestao');
  const [title, setTitle] = useState('');
  const [pieces, setPieces] = useState<Piece[]>([textPiece()]);
  const [anonymous, setAnonymous] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [preview, setPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const [grown, setGrown] = useState<'title' | 'desc' | null>(null);
  const [crops, setCrops] = useState<File[]>([]);
  const imageRef = useRef<HTMLInputElement>(null);
  const caret = useRef({ id: '', start: 0, end: 0 });
  const fields = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const message = messageOf(pieces);
  const images = imagesOf(pieces);
  const ready = Boolean(title.trim() && (message || images.length) && progress === null);

  function remember(id: string, node: HTMLTextAreaElement) {
    caret.current = { id, start: node.selectionStart ?? 0, end: node.selectionEnd ?? 0 };
  }

  function rememberActive() {
    const active = document.activeElement;
    if (!(active instanceof HTMLTextAreaElement)) return;
    const id = Object.keys(fields.current).find((key) => fields.current[key] === active);
    if (id) remember(id, active);
  }

  function reset() {
    setTitle('');
    setPieces([textPiece()]);
    setAnonymous(false);
    setDestination('lideranca');
    setType('sugestao');
    setPreview(false);
    setGrown(null);
    setCrops([]);
  }

  function close(next: boolean) {
    if (!next && crops.length) return;
    if (!next) {
      setSending(false);
      reset();
    }
    onOpenChange(next);
  }

  async function send() {
    if (!ready || sending) return;
    setSending(true);
    try {
      const saved = await submitFeedback({ destination, type, title: title.trim(), message: message || 'Imagem', anonymous, images, blocks: blocksOf(pieces) });
      toast.success('Sugestão enviada.');
      reset();
      onCreated?.(saved.feedback);
      window.dispatchEvent(new CustomEvent('unica-suggestion', { detail: saved.feedback }));
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível enviar a sugestão.');
    } finally {
      setSending(false);
    }
  }

  function insertImage(url: string, name?: string) {
    setPieces((current) => {
      if (current.filter((piece) => piece.type === 'image').length >= 8) {
        toast.error('Dá para enviar até 8 imagens.');
        return current;
      }
      const saved = caret.current;
      let index = current.findIndex((piece) => piece.type === 'text' && piece.id === saved.id);
      if (index < 0) {
        for (let cursor = current.length - 1; cursor >= 0; cursor -= 1) {
          if (current[cursor]?.type === 'text') {
            index = cursor;
            break;
          }
        }
      }
      const row = current[index];
      const image: Piece = { id: `imagem-${Date.now()}-${Math.random().toString(16).slice(2)}`, type: 'image', url, name };
      if (!row || row.type !== 'text') return [...current, image, textPiece()];
      const start = saved.id === row.id ? saved.start : row.text.length;
      const end = saved.id === row.id ? saved.end : row.text.length;
      const before = row.text.slice(0, start);
      const after = row.text.slice(end);
      const next = textPiece(after);
      caret.current = { id: next.id, start: 0, end: 0 };
      const copy = [...current];
      copy.splice(index, 1, { ...row, text: before }, image, next);
      return copy;
    });
  }

  function dropImage(id: string) {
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
      return merged;
    });
  }

  async function uploadImage(file: File) {
    try {
      setProgress(0);
      const uploaded = await uploadMedia(file, setProgress);
      if (uploaded.url) insertImage(uploaded.url, uploaded.name || file.name);
    } catch {
      toast.error('Não foi possível enviar a imagem.');
    } finally {
      setProgress(null);
    }
  }

  function addImages(list: File[]) {
    const photos = list.filter((file) => (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name)) && file.type !== 'image/svg+xml');
    if (!photos.length) {
      toast.error('Anexe somente imagens.');
      return;
    }
    const used = pieces.filter((piece) => piece.type === 'image').length + crops.length;
    if (used + photos.length > 8) {
      toast.error('Dá para enviar até 8 imagens.');
      return;
    }
    const gifs = photos.filter((file) => classifyFile(file) === 'gif');
    const stills = photos.filter((file) => classifyFile(file) !== 'gif');
    gifs.forEach((file) => void uploadImage(file));
    if (stills.length) setCrops((current) => [...current, ...stills]);
  }

  function pasteMessage(event: ClipboardEvent<HTMLTextAreaElement>) {
    if (clipboardText(event.clipboardData)) {
      const field = event.currentTarget;
      const selected = Math.max(0, (field.selectionEnd ?? 0) - (field.selectionStart ?? 0));
      const room = Math.max(0, MESSAGE_LIMIT - message.length + selected);
      pasteFieldText(event, room);
      return;
    }
    const files = [...event.clipboardData.files].filter((file) => file.type.startsWith('image/'));
    const fromItems = files.length ? files : [...event.clipboardData.items].flatMap((item) => {
      if (!item.type.startsWith('image/')) return [];
      const file = item.getAsFile();
      return file ? [file] : [];
    });
    if (!fromItems.length) return;
    event.preventDefault();
    const id = Object.keys(fields.current).find((key) => fields.current[key] === event.currentTarget);
    if (id) remember(id, event.currentTarget);
    addImages(fromItems);
  }

  const written = message.length;

  return (
    <>
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        showCloseButton={false}
        overlayClassName="bg-[rgba(31,27,46,0.38)] backdrop-blur-none"
        className={`!flex max-h-[min(92vh,860px)] w-[min(520px,calc(100%-2rem))] !max-w-none !flex-col !gap-0 !overflow-hidden !rounded-[22px] !border-0 !bg-white !p-0 shadow-[0_30px_80px_-20px_rgba(79,51,184,0.45)] ${grown ? 'min-h-[min(78vh,640px)]' : ''}`}
        onEscapeKeyDown={(event) => { if (crops.length) event.preventDefault(); }}
        onPointerDownOutside={(event) => { if (crops.length || (event.target as HTMLElement | null)?.closest('[data-journal-overlay]')) event.preventDefault(); }}
        onInteractOutside={(event) => { if (crops.length || (event.target as HTMLElement | null)?.closest('[data-journal-overlay]')) event.preventDefault(); }}
      >
        <div className="flex items-center justify-between px-[26px] pt-[22px] pb-4">
          <DialogTitle className="flex items-center gap-2.5 text-lg font-bold text-[#1f1b2e]">
            <MessageSquare className="h-5 w-5 text-[#6644e0]" />
            Nova sugestão
          </DialogTitle>
          <button type="button" aria-label="Fechar" onClick={() => close(false)} className="grid h-[30px] w-[30px] place-items-center rounded-full text-lg leading-none text-[#8a85a0] hover:bg-[#f6f3ff] hover:text-[#6644e0]">×</button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-[26px]">
          {preview ? (
            <div className="mb-3.5 rounded-[22px] bg-white p-4 shadow-[10px_10px_24px_#d8d2ee,-6px_-6px_18px_#fff,0_0_0_1px_#e8e4f4]">
              <div className="mb-3 flex flex-wrap gap-2">
                <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#4f33b8] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff]">{destinations.find((item) => item.id === destination)?.label}</span>
                <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#4f33b8] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff]">{types.find((item) => item.id === type)?.label}</span>
              </div>
              <h3 className="mb-1.5 text-base font-semibold break-words text-[#1f1b2e]"><EmojiText text={title.trim()} className="h-[1.05em] w-[1.05em]" /></h3>
              <div className="flex flex-col gap-2">
                {pieces.map((piece) => piece.type === 'text'
                  ? (piece.text.trim() ? <p key={piece.id} className="text-[13.5px] leading-normal break-words whitespace-pre-wrap text-[#4a4560]"><EmojiText text={piece.text} className="h-[1.1em] w-[1.1em]" /></p> : null)
                  : <FeedPhoto key={piece.id} src={piece.url} alt={piece.name || 'Imagem'} className="rounded-xl" />)}
              </div>
              <small className="mt-3 block text-xs text-[#8a85a0]">{anonymous ? 'Será enviado anonimamente' : 'Será enviado com o seu nome'}</small>
            </div>
          ) : (
            <div className="space-y-3.5 pb-1">
              <fieldset>
                <legend className="mb-2 text-[11px] font-semibold tracking-[0.08em] text-[#8a85a0] uppercase">Destino</legend>
                <div className="flex items-center gap-1.5">
                  {destinations.map((item) => (
                    <button key={item.id} type="button" aria-pressed={destination === item.id} onClick={() => setDestination(item.id)} className={`choice-chip flex items-center justify-center gap-1.5 rounded-[11px] text-[13px] font-medium outline-none ${destination === item.id ? 'border border-[#6644e0] bg-[#6644e0] text-white shadow-[0_6px_14px_-6px_rgba(102,68,224,0.7)]' : 'border border-[#e8e4f4] bg-white text-[#4a4560]'}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${destination === item.id ? 'bg-white' : 'bg-[#9b82ff]'}`} />
                      {item.label}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend className="mb-2 text-[11px] font-semibold tracking-[0.08em] text-[#8a85a0] uppercase">Tipo</legend>
                <div className="flex items-center gap-1.5">
                  {types.map((item) => (
                    <button key={item.id} type="button" aria-pressed={type === item.id} onClick={() => setType(item.id)} className={`choice-chip flex items-center justify-center gap-1.5 rounded-[11px] text-[13px] font-medium outline-none ${type === item.id ? 'border border-[#6644e0] bg-[#6644e0] text-white shadow-[0_6px_14px_-6px_rgba(102,68,224,0.7)]' : 'border border-[#e8e4f4] bg-white text-[#4a4560]'}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${type === item.id ? 'bg-white' : 'bg-[#9b82ff]'}`} />
                      {item.label}
                    </button>
                  ))}
                </div>
              </fieldset>
              <div>
                <label htmlFor="feedback-titulo" className="mb-2 block text-[11px] font-semibold tracking-[0.08em] text-[#8a85a0] uppercase">Título</label>
                <div className="relative">
                  <textarea id="feedback-titulo" value={title} maxLength={100} rows={1} onChange={(event) => setTitle(event.target.value.replace(/\n/g, ' ').slice(0, 100))} onFocus={() => setGrown('title')} onBlur={() => setGrown(null)} placeholder="Título da sugestão" className={`suggestion-title ${field} ${grown === 'title' ? 'is-open' : ''} text-transparent caret-[#1f1b2e]`} />
                  <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden px-3 py-2.5 text-sm leading-normal text-[#1f1b2e]">
                    {title ? <EmojiText text={title} /> : <span className="text-[#b4b0c6]">Título da sugestão</span>}
                  </div>
                </div>
              </div>
              <div>
                <label htmlFor="feedback-mensagem" className="mb-2 block text-[11px] font-semibold tracking-[0.08em] text-[#8a85a0] uppercase">Mensagem</label>
                <div className={`suggestion-desc flex flex-col gap-2 rounded-[14px] border-[1.5px] border-transparent bg-[#f6f5fa] px-3 py-[11px] ${grown === 'desc' ? 'is-open' : ''}`} onFocus={() => setGrown('desc')}>
                  {pieces.map((piece, index) => piece.type === 'text' ? (
                    <div key={piece.id} data-text-field={piece.id} className="relative min-h-[28px] w-full">
                      <div aria-hidden className="pointer-events-none whitespace-pre-wrap break-words text-sm leading-normal text-[#1f1b2e]">
                        {piece.text ? <ComposerEmojiText text={piece.text} className="h-[1.1em] w-[1.1em]" /> : index === 0 && !message && !images.length ? <span className="text-[#b4b0c6]">Escreva sua mensagem</span> : null}
                        {piece.text.endsWith('\n') ? <br /> : null}
                      </div>
                      <textarea
                        id={index === 0 ? 'feedback-mensagem' : piece.id}
                        ref={(node) => { fields.current[piece.id] = node; if (node) fitComposerField(node, Boolean(pieces[index + 1] && pieces[index + 1]?.type !== 'text'), 4000); }}
                        value={piece.text}
                        maxLength={MESSAGE_LIMIT}
                        rows={index === 0 && pieces.length === 1 ? 3 : 1}
                        placeholder={index === 0 && !message && !images.length ? 'Escreva sua mensagem' : ''}
                        onChange={(event) => {
                          const others = pieces.filter((item) => item.type === 'text' && item.id !== piece.id).reduce((sum, item) => sum + (item.type === 'text' ? item.text.length : 0), 0);
                          const room = Math.max(0, MESSAGE_LIMIT - others - Math.max(0, pieces.filter((item) => item.type === 'text').length - 1));
                          const value = event.target.value.slice(0, room);
                          remember(piece.id, event.target);
                          setPieces((current) => current.map((item) => (item.id === piece.id && item.type === 'text' ? { ...item, text: value } : item)));
                          fitComposerField(event.target, Boolean(pieces[index + 1] && pieces[index + 1]?.type !== 'text'), 4000);
                        }}
                        onFocus={(event) => { setGrown('desc'); remember(piece.id, event.currentTarget); }}
                        onSelect={(event) => remember(piece.id, event.currentTarget)}
                        onClick={(event) => remember(piece.id, event.currentTarget)}
                        onKeyUp={(event) => remember(piece.id, event.currentTarget)}
                        onBlur={(event) => { if (!event.currentTarget.parentElement?.parentElement?.contains(event.relatedTarget as Node)) setGrown(null); }}
                        onPaste={pasteMessage}
                        className="absolute inset-0 h-full w-full resize-none overflow-hidden border-0 bg-transparent p-0 text-sm leading-normal text-transparent outline-none placeholder:text-transparent"
                      />
                    </div>
                  ) : (
                    <span key={piece.id} className="relative block">
                      <FeedPhoto src={piece.url} alt={piece.name || 'Imagem'} className="rounded-xl" />
                      <button type="button" aria-label="Remover imagem" onClick={() => dropImage(piece.id)} className="absolute top-2 right-2 z-10 grid h-6 w-6 place-items-center rounded-full bg-white text-[#1f1b2e] shadow"><X className="h-3.5 w-3.5" /></button>
                    </span>
                  ))}
                </div>
                {progress !== null ? (
                  <div className="mt-2">
                    <p className="mb-1 text-xs text-[#8a85a0]">{progress <= 0 ? 'Preparando...' : `Enviando ${Math.round(progress * 100)}%`}</p>
                    <div className="h-1 overflow-hidden rounded-full bg-[#ece6ff]"><div className="h-full bg-[#6644e0]" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
                  </div>
                ) : null}
                <p className="mt-1 text-right text-[11.5px] text-[#8a85a0]">{written}/{MESSAGE_LIMIT}</p>
              </div>
              <label className="relative flex w-fit cursor-pointer items-center gap-2 text-[13px] text-[#4a4560] select-none">
                <input type="checkbox" className="peer sr-only" checked={anonymous} onChange={(event) => setAnonymous(event.target.checked)} />
                <span className="relative h-5 w-[34px] shrink-0 rounded-full bg-[#d9d5e8] transition peer-checked:bg-[#7c5cf5] after:absolute after:top-0.5 after:left-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow-[0_1px_3px_rgba(0,0,0,0.2)] after:transition peer-checked:after:translate-x-3.5" />
                Enviar anonimamente
              </label>
            </div>
          )}
        </div>

        <input ref={imageRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple className="hidden" onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ''; addImages(files); }} />
        <div className="flex items-center justify-between gap-2 border-t border-[#e8e4f4] px-[26px] py-3.5">
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Adicionar imagem" onMouseDown={rememberActive} onClick={() => imageRef.current?.click()} className="grid h-[42px] min-w-[42px] shrink-0 place-items-center rounded-full bg-white text-[#6644e0] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff] hover:text-[#4f33b8]">
              <ImagePlus className="h-[19px] w-[19px]" strokeWidth={2} />
            </button>
            <button type="button" aria-label={preview ? 'Editar sugestão' : 'Visualizar sugestão'} aria-pressed={preview} onClick={() => setPreview((openPreview) => !openPreview)} className={`grid h-[42px] min-w-[42px] shrink-0 place-items-center rounded-full bg-white shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff] ${preview ? 'text-[#4f33b8]' : 'text-[#6644e0] hover:text-[#4f33b8]'}`}>
              <Eye className="h-[19px] w-[19px]" strokeWidth={2} />
            </button>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => close(false)}>Cancelar</Button>
            <Button type="button" disabled={!ready || sending} onClick={() => void send()} className="gap-2">
              <Send className="h-4 w-4" />
              {sending ? 'Enviando...' : 'Enviar'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
    {crops[0] ? (
      <ImageCrop
        key={`${crops[0].name}-${crops[0].size}-${crops[0].lastModified}-${crops.length}`}
        file={crops[0]}
        onCancel={() => setCrops((current) => current.slice(1))}
        onConfirm={(file) => { setCrops((current) => current.slice(1)); void uploadImage(file); }}
      />
    ) : null}
    </>
  );
};
