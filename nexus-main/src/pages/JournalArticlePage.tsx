import { AudioTrim } from '@/components/social/AudioTrim';
import { SpeedButton, useAudioRate } from '@/components/social/AudioSpeed';
import { ImageCrop } from '@/components/journal/ImageCrop';
import { JournalEditor } from '@/components/journal/JournalEditor';
import { JournalBadge, JournalRichText } from '@/components/journal/JournalVisual';
import { CommentThread, ReplyChip, commentClock, type ThreadComment } from '@/components/social/CommentThread';
import { ComposerExtras } from '@/components/social/ComposerExtras';
import { ZoomImage } from '@/components/social/PhotoGallery';
import { WaveAudio } from '@/components/social/WaveAudio';
import { PageFrame } from '@/components/shell/PageFrame';
import { useJournalArticles, useJournalSaved } from '@/components/journal/useJournal';
import {
  addJournalComment,
  type JournalComment,
  type JournalCommentMedia,
  archiveJournalArticle,
  deleteJournalComment,
  toggleJournalCommentLike,
  articleCover,
  canManageJournal,
  purgeJournalArticle,
  restoreJournalArticle,
  readingMinutes,
  toggleJournalPin,
  toggleJournalReaction,
  resolveJournalAsset,
  toggleJournalSave,
} from '@/data/journal';
import { JournalShareDialog } from '@/components/journal/JournalShareDialog';
import { currentUser } from '@/data/mockData';
import { uploadMedia } from '@/lib/feed';
import { cn } from '@/lib/utils';
import { ArrowLeft, Bookmark, FileText, Heart, ImagePlay, Megaphone, MessageCircle, Mic, Paperclip, Pencil, Pin, RotateCcw, Send, Smile, Sticker, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState, type FC } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

const JournalAudio: FC<{ url: string; start?: number; duration?: number }> = ({ url, start = 0, duration }) => {
  const { ref, rate, cycle, apply } = useAudioRate();
  useEffect(() => {
    const audio = ref.current;
    if (!audio) return;
    const place = () => {
      if (audio.currentTime < start || (duration && audio.currentTime >= start + duration)) audio.currentTime = start;
    };
    const tick = () => {
      if (duration && audio.currentTime >= start + duration) {
        audio.pause();
        audio.currentTime = start;
      }
    };
    audio.addEventListener('play', place);
    audio.addEventListener('timeupdate', tick);
    return () => {
      audio.removeEventListener('play', place);
      audio.removeEventListener('timeupdate', tick);
    };
  }, [start, duration, ref]);
  return (
    <div className="flex w-full items-center gap-2">
      <audio ref={ref} controls src={url} preload="metadata" className="min-w-0 flex-1" onPlay={apply} />
      <SpeedButton rate={rate} onCycle={cycle} />
    </div>
  );
};

function journalThreads(comments: JournalComment[], name: string, canManage: boolean): ThreadComment[] {
  const row = (item: JournalComment, replies: ThreadComment[]): ThreadComment => ({
    id: item.id,
    author: item.author,
    body: item.text,
    ...commentClock('', item.date),
    likes: item.likes ?? 0,
    liked: (item.likedBy ?? []).includes(name),
    media: item.media,
    canDelete: item.author === name || canManage,
    saveStickers: false,
    replies,
  });
  return comments.filter((item) => !item.replyTo).map((item) => row(item, comments.filter((entry) => entry.replyTo === item.id).map((entry) => row(entry, []))));
}

function commentTool(on: boolean) {
  return `grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full transition ${on ? 'bg-[#6644e0] text-white shadow-none' : 'bg-transparent text-[#6b6682] hover:bg-white hover:text-[#6644e0] hover:shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff]'}`;
}

const CommentComposer: FC<{
  value: string;
  placeholder: string;
  label: string;
  autoFocus?: boolean;
  hold?: boolean;
  onChange: (value: string) => void;
  onSend: (text: string, media: JournalCommentMedia[]) => void;
}> = ({ value, placeholder, label, autoFocus, hold, onChange, onSend }) => {
  const [media, setMedia] = useState<JournalCommentMedia[]>([]);
  const [recording, setRecording] = useState(false);
  const [crops, setCrops] = useState<File[]>([]);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [panel, setPanel] = useState<'emoji' | 'sticker' | 'gif' | null>(null);
  const [writing, setWriting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const live = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const busy = media.some((item) => item.url.startsWith('blob:'));
  useEffect(() => () => {
    const rec = recorder.current;
    if (rec && rec.state !== 'inactive') {
      rec.onstop = null;
      rec.ondataavailable = null;
      try { rec.stop(); } catch { /* a gravação já tinha parado */ }
    }
    live.current?.getTracks().forEach((track) => track.stop());
  }, []);

  async function placeFile(file: File, kind: JournalCommentMedia['kind']) {
    if (media.length >= 8) {
      toast.error('Dá para enviar até 8 arquivos.');
      return;
    }
    const local = URL.createObjectURL(file);
    setMedia((current) => [...current, { kind, url: local, name: file.name }]);
    try {
      const uploaded = await uploadMedia(file);
      setMedia((current) => current.map((item) => (item.url === local ? { ...item, url: uploaded.url, name: uploaded.name || item.name } : item)));
    } catch {
      setMedia((current) => current.filter((item) => item.url !== local));
      toast.error('Não foi possível enviar o arquivo.');
    }
  }

  async function addFile(file: File) {
    if (media.length >= 8) {
      toast.error('Dá para enviar até 8 arquivos.');
      return;
    }
    const kind: JournalCommentMedia['kind'] = file.type === 'image/gif' || /\.gif$/i.test(file.name)
      ? 'gif'
      : file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name)
        ? 'image'
        : file.type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|aac)$/i.test(file.name)
          ? 'audio'
          : file.type.startsWith('video/') || /\.(mp4|m4v|mov|webm|mkv|3gp|avi|mpeg|mpg)$/i.test(file.name)
            ? 'video'
            : 'document';
    if (kind === 'audio') {
      if (file.size > 80 * 1024 * 1024) {
        toast.error('O áudio passa de 80 MB.');
        return;
      }
      setAudioFile(file);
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
        const blob = new Blob(chunks.current, { type: rec.mimeType || 'audio/webm' });
        if (blob.size < 1) return;
        void addFile(new File([blob], 'gravacao.webm', { type: blob.type || 'audio/webm' }));
      };
      recorder.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      live.current = null;
      setRecording(false);
      toast.error('Não foi possível gravar o áudio.');
    }
  }

  function pushPiece(kind: 'sticker' | 'gif', url: string, name: string) {
    setMedia((current) => (current.length >= 8 ? current : [...current, { kind, url, name }]));
  }

  useEffect(() => {
    if (!autoFocus) return;
    const field = boxRef.current?.querySelector('textarea');
    field?.focus();
    boxRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [autoFocus]);

  const dropPiece = (url: string) => setMedia((current) => current.filter((piece) => piece.url !== url));

  return (
    <div ref={boxRef} className="mt-2" data-reply-box>
      {media.length ? (
        <div className="mb-2 flex w-full flex-col gap-2">
          {media.some((item) => item.kind === 'audio' || item.kind === 'document') ? (
            <div className="flex w-full flex-col gap-1.5">
              {media.filter((item) => item.kind === 'audio' || item.kind === 'document').map((item) => (
                <div key={item.url} className={item.kind === 'audio' ? 'w-full' : 'relative w-fit max-w-full'}>
                  {item.kind === 'audio' ? <WaveAudio url={item.url} onRemove={() => dropPiece(item.url)} /> : <span className="inline-flex items-center gap-1 rounded-xl bg-[#F5F7FC] px-2 py-1 pr-7 text-xs"><FileText className="h-3.5 w-3.5" />{item.name || 'Arquivo'}</span>}
                  {item.kind === 'audio' ? null : <button type="button" aria-label="Remover arquivo" className="absolute -right-1 -top-1 rounded-full bg-white p-0.5" onClick={() => dropPiece(item.url)}><X className="h-3 w-3" /></button>}
                </div>
              ))}
            </div>
          ) : null}
          {media.some((item) => item.kind === 'sticker' || item.kind === 'gif') ? (
            <div className="flex w-full flex-wrap gap-2">
              {media.filter((item) => item.kind === 'sticker' || item.kind === 'gif').map((item) => (
                <span key={item.url} className="relative h-24 w-24 shrink-0">
                  <img src={item.url} alt={item.kind === 'gif' ? 'GIF' : 'Figurinha'} className="h-24 w-24 rounded-xl bg-[#F5F1FF] object-contain" />
                  <button type="button" aria-label="Remover arquivo" className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-white text-[#1f1b2e]" onClick={() => dropPiece(item.url)}><X className="h-3 w-3" /></button>
                </span>
              ))}
            </div>
          ) : null}
          {media.some((item) => item.kind === 'image') ? (
            <div className="flex w-full flex-col gap-2">
              {media.filter((item) => item.kind === 'image').map((item) => (
                <div key={item.url} className="relative w-full">
                  <img src={item.url} alt="" className="block h-auto max-h-[420px] w-full rounded-xl object-contain" />
                  <button type="button" aria-label="Remover arquivo" className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-white text-[#1f1b2e]" onClick={() => dropPiece(item.url)}><X className="h-3.5 w-3.5" /></button>
                </div>
              ))}
            </div>
          ) : null}
          {media.some((item) => item.kind === 'video') ? (
            <div className="flex w-full flex-col gap-2">
              {media.filter((item) => item.kind === 'video').map((item) => (
                <div key={item.url} className="relative w-full">
                  <video key={item.url} src={item.url} controls playsInline preload="metadata" className="block h-auto max-h-[420px] w-full rounded-xl bg-black object-contain" />
                  <button type="button" aria-label="Remover arquivo" className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-white text-[#1f1b2e]" onClick={() => dropPiece(item.url)}><X className="h-3.5 w-3.5" /></button>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      <input ref={fileRef} type="file" multiple accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.txt" className="hidden" onChange={(event) => {
        const files = [...(event.target.files ?? [])];
        event.target.value = '';
        const photos = files.filter((file) => file.type.startsWith('image/') && file.type !== 'image/gif');
        files.filter((file) => !photos.includes(file)).forEach((file) => void addFile(file));
        if (photos.length) setCrops((current) => [...current, ...photos]);
      }} />
      <div className={`flex gap-1 border-[1.5px] border-transparent bg-[#f6f5fa] py-[5px] pr-1.5 pl-1.5 transition focus-within:border-[#9b82ff] focus-within:bg-white focus-within:shadow-[0_8px_22px_-12px_rgba(102,68,224,0.45)] ${writing ? 'items-end rounded-[22px]' : 'items-center rounded-full'}`}>
        <div className="flex shrink-0 items-center gap-0.5">
          <button type="button" aria-label="Anexar arquivo" onClick={() => fileRef.current?.click()} className={commentTool(false)}><Paperclip className="h-[19px] w-[19px]" strokeWidth={2} /></button>
          <button type="button" aria-label="Emoji" aria-expanded={panel === 'emoji'} onClick={() => setPanel((current) => current === 'emoji' ? null : 'emoji')} className={commentTool(panel === 'emoji')}><Smile className="h-[19px] w-[19px]" strokeWidth={2} /></button>
          <button type="button" aria-label="Figurinha" aria-expanded={panel === 'sticker'} onClick={() => setPanel((current) => current === 'sticker' ? null : 'sticker')} className={commentTool(panel === 'sticker')}><Sticker className="h-[19px] w-[19px]" strokeWidth={2} /></button>
          <button type="button" aria-label="GIF ou imagem" aria-expanded={panel === 'gif'} onClick={() => setPanel((current) => current === 'gif' ? null : 'gif')} className={commentTool(panel === 'gif')}><ImagePlay className="h-[19px] w-[19px]" strokeWidth={2} /></button>
        </div>
        <span className="mx-1.5 h-[22px] w-px shrink-0 bg-[#e8e4f4]" />
        <textarea value={value} onChange={(event) => onChange(event.target.value)} onFocus={() => setWriting(true)} onBlur={() => { if (!value.trim()) setWriting(false); }} placeholder={placeholder} rows={writing ? 4 : 1} className={`min-w-0 flex-1 resize-none border-0 bg-transparent px-1 py-2 text-sm leading-5 text-[#1f1b2e] outline-none transition-[min-height] duration-200 placeholder:text-[#a8a3bd] ${writing ? 'min-h-[96px]' : 'min-h-[38px]'}`} />
        <button type="button" aria-label={recording ? 'Parar gravação' : 'Gravar áudio'} aria-pressed={recording} onClick={() => void toggleRecord()} className={recording ? 'grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full bg-[#DB2777] text-white' : commentTool(false)}><Mic className="h-[19px] w-[19px]" strokeWidth={2} /></button>
        <button type="button" aria-label={label} disabled={busy || hold || (!value.trim() && media.length === 0)} onClick={() => { onSend(value, media); setMedia([]); }} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#6644e0] text-white shadow-none hover:bg-[#4f33b8] disabled:cursor-not-allowed disabled:bg-[#d9ccff]"><Send className="h-[18px] w-[18px]" strokeWidth={2.2} /></button>
      </div>
      <ComposerExtras
        hideTrigger
        panel={panel}
        onPanel={setPanel}
        onEmoji={(emoji) => onChange(`${value}${emoji}`)}
        onSticker={(url) => pushPiece('sticker', url, 'Figurinha')}
        onGif={(url) => pushPiece('gif', url, 'GIF')}
      />
      {audioFile ? (
        <AudioTrim
          file={audioFile}
          onCancel={() => setAudioFile(null)}
          onConfirm={(ready) => { setAudioFile(null); void placeFile(ready, 'audio'); }}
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

export const JournalArticlePage: FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const articles = useJournalArticles();
  const savedIds = useJournalSaved();
  const article = articles.find((item) => item.id === id);
  const [comment, setComment] = useState('');
  const [reply, setReply] = useState<{ id: string; name: string } | null>(null);
  const [reveal, setReveal] = useState<{ id: string; tick: number } | null>(null);
  const [editing, setEditing] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const canManage = canManageJournal(currentUser);

  if (!article || ((article.status === 'draft' || article.status === 'removed') && !canManage)) {
    return (
      <PageFrame>
        <p className="text-sm text-muted-foreground">Esta publicação não está disponível.</p>
        <Link to="/announcements" className="mt-4 inline-flex text-sm font-medium text-primary">Voltar ao Jornal</Link>
      </PageFrame>
    );
  }

  const reacted = article.reactedBy.includes(currentUser.name);

  function sendComment(text: string, media?: JournalCommentMedia[]) {
    if (!article || (!text.trim() && !(media && media.length))) return;
    const parentId = reply?.id;
    const first = reply?.name.split(' ')[0];
    if (parentId && first && text.trim() === `@${first}` && !(media && media.length)) return;
    addJournalComment(article.id, currentUser.name, text, parentId, media);
    if (parentId) setReveal({ id: parentId, tick: Date.now() });
    setComment('');
    setReply(null);
  }

  function startReply(rootId: string, name: string) {
    const first = name.split(' ')[0] || name;
    setReply({ id: rootId, name });
    setComment(`@${first} `);
    window.setTimeout(() => {
      const field = document.querySelector('#comentarios-noticia textarea');
      if (!(field instanceof HTMLTextAreaElement)) return;
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
      field.scrollIntoView({ block: 'nearest' });
    }, 30);
  }

  function cancelReply() {
    if (reply) {
      const prefix = `@${reply.name.split(' ')[0] || reply.name}`;
      setComment((current) => (current.startsWith(`${prefix} `) ? current.slice(prefix.length + 1) : current.trim() === prefix ? '' : current));
    }
    setReply(null);
  }

  function pin() {
    if (!article) return;
    const result = toggleJournalPin(article.id);
    if (result.replacedId) toast.success('A publicação mais antiga saiu do destaque.');
  }

  function postOnMural() {
    if (!article) return;
    setShareOpen(true);
  }

  return (
    <>
    <PageFrame>
        <article className="min-w-0 flex-1">
          <Link to="/announcements" className="mb-[18px] flex w-fit items-center gap-2 text-[15px] text-gray-500 hover:text-blue-600">
            <ArrowLeft className="h-4 w-4" />
            Jornal
          </Link>
          <div className="mx-auto w-full max-w-[980px] rounded-3xl bg-white px-6 py-[22px] shadow-[0_2px_10px_rgba(60,40,140,0.06)] sm:px-8 sm:py-8">
            <div className="relative overflow-hidden rounded-[20px] bg-white px-5 py-6 shadow-[0_3px_16px_rgba(60,40,140,0.10)] before:absolute before:top-0 before:bottom-0 before:left-0 before:w-[5px] before:bg-[#6D32F5] sm:px-5 sm:py-8">
              <JournalBadge category={article.category} className="w-fit" />
              <h1 className="mt-[22px] text-[clamp(26px,4vw,38px)] font-semibold leading-[1.15] tracking-[-0.02em] text-gray-800">{article.title}</h1>
              <p className="mt-3 mb-[30px] text-[15px] text-gray-500">
                {article.author} · {new Date(article.date).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })} · {readingMinutes(article.content)} min de leitura
                {article.status === 'draft' ? ' · Rascunho' : ''}
                {article.status === 'removed' ? ' · Na lixeira' : ''}
              </p>
              {articleCover(article) ? <ZoomImage src={articleCover(article) ?? ''} className="mb-[22px] aspect-[16/8] w-full rounded-2xl object-cover" /> : null}
              <JournalRichText content={article.content} className="max-w-[70ch] space-y-[22px] text-base leading-[1.75]" />
              {article.media.length > 0 ? (
                <div className="mt-[22px] space-y-4">
                  {article.media.filter((item) => item.kind === 'image').map((item) => (
                    <ZoomImage key={item.id} src={resolveJournalAsset(item.url)} alt={item.name} className="w-full rounded-2xl" />
                  ))}
                  {article.media.filter((item) => item.kind === 'audio').map((item) => (
                    <JournalAudio key={item.id} url={resolveJournalAsset(item.url)} start={item.start} duration={item.duration} />
                  ))}
                  {article.media.filter((item) => item.kind === 'video').map((item) => (
                    <video key={item.id} controls playsInline src={resolveJournalAsset(item.url)} className="block h-auto max-h-[420px] w-full rounded-2xl bg-black object-contain" />
                  ))}
                  {article.media.filter((item) => item.kind === 'document').map((item) => {
                    const ext = item.name.split('.').pop()?.toUpperCase() || 'ARQ';
                    return (
                      <a key={item.id} href={resolveJournalAsset(item.url)} download={item.name} className="flex items-center gap-3 rounded-2xl bg-[#F5F7FC] px-4 py-3 text-gray-800">
                        <span className="grid h-11 w-11 place-items-center rounded-xl bg-white text-[#6D32F5] shadow-[0_4px_14px_rgba(60,40,140,0.12)]"><FileText className="h-5 w-5" /></span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold">{item.name}</span>
                          <span className="text-xs text-gray-500">{ext}</span>
                        </span>
                      </a>
                    );
                  })}
                </div>
              ) : null}
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-2.5">
              <button type="button" aria-pressed={reacted} onClick={() => toggleJournalReaction(article.id, currentUser.name)} className={cn('inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-[14px] bg-white px-3.5 text-sm font-medium text-gray-500 shadow-[0_4px_14px_rgba(60,40,140,0.12)] transition-transform hover:-translate-y-px focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6D32F5]', reacted && 'bg-[#6D32F5] text-white')}>
                <Heart className={cn('h-4 w-4', reacted && 'fill-current')} />
                {article.reactions}
              </button>
              <button type="button" aria-label={savedIds.includes(article.id) ? 'Salva' : 'Salvar'} aria-pressed={savedIds.includes(article.id)} onClick={() => toggleJournalSave(article.id)} className={cn('grid h-11 min-w-11 place-items-center rounded-[14px] bg-white text-gray-500 shadow-[0_4px_14px_rgba(60,40,140,0.12)] transition-transform hover:-translate-y-px focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6D32F5]', savedIds.includes(article.id) && 'bg-[#6D32F5] text-white')}>
                <Bookmark className="h-4 w-4" fill={savedIds.includes(article.id) ? 'currentColor' : 'none'} />
              </button>
              <button type="button" aria-label="Comentários" onClick={() => document.getElementById('comentarios-noticia')?.scrollIntoView({ behavior: 'smooth' })} className="inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-[14px] bg-white px-3.5 text-sm font-medium text-gray-500 shadow-[0_4px_14px_rgba(60,40,140,0.12)] transition-transform hover:-translate-y-px">
                <MessageCircle className="h-4 w-4" />
                {article.comments.length}
              </button>
              <span className="min-w-4 flex-1 basis-full sm:basis-auto" />
              {canManage && article.status !== 'removed' ? (
                <button type="button" aria-label="Editar" onClick={() => setEditing(true)} className="grid h-11 min-w-11 place-items-center rounded-[14px] bg-white text-gray-500 shadow-[0_4px_14px_rgba(60,40,140,0.12)] transition-transform hover:-translate-y-px"><Pencil className="h-4 w-4" /></button>
              ) : null}
              {canManage && article.status === 'published' ? (
                <button type="button" aria-label={article.pinned ? 'Desafixar' : 'Fixar'} aria-pressed={article.pinned} onClick={pin} className={cn('grid h-11 min-w-11 place-items-center rounded-[14px] shadow-[0_4px_14px_rgba(60,40,140,0.12)] transition-transform hover:-translate-y-px', article.pinned ? 'bg-[#6D32F5] text-white' : 'bg-white text-gray-500')}><Pin className="h-4 w-4" fill={article.pinned ? 'currentColor' : 'none'} /></button>
              ) : null}
              {canManage && article.status === 'published' ? (
                <button type="button" aria-label="Divulgar" onClick={postOnMural} className="grid h-11 min-w-11 place-items-center rounded-[14px] bg-white text-gray-500 shadow-[0_4px_14px_rgba(60,40,140,0.12)] transition-transform hover:-translate-y-px"><Megaphone className="h-4 w-4" /></button>
              ) : null}
              {canManage && article.status === 'published' ? (
                <button type="button" aria-label="Excluir publicação" onClick={() => { if (!window.confirm('Mover esta publicação para a lixeira?')) return; archiveJournalArticle(article.id); navigate('/announcements'); }} className="grid h-11 min-w-11 place-items-center rounded-[14px] bg-white text-gray-500 shadow-[0_4px_14px_rgba(60,40,140,0.12)] transition-transform hover:-translate-y-px hover:text-[#D6334B]"><Trash2 className="h-4 w-4" /></button>
              ) : null}
              {canManage && article.status === 'removed' ? (
                <>
                  <button type="button" aria-label="Restaurar" onClick={() => { if (!window.confirm('Restaurar esta publicação?')) return; restoreJournalArticle(article.id); }} className="grid h-11 min-w-11 place-items-center rounded-[14px] bg-white text-gray-500 shadow-[0_4px_14px_rgba(60,40,140,0.12)]"><RotateCcw className="h-4 w-4" /></button>
                  <button type="button" aria-label="Excluir de vez" onClick={() => { if (!window.confirm('Excluir esta publicação de vez?')) return; purgeJournalArticle(article.id); navigate('/announcements'); }} className="grid h-11 min-w-11 place-items-center rounded-[14px] bg-white text-gray-500 shadow-[0_4px_14px_rgba(60,40,140,0.12)] hover:text-[#D6334B]"><Trash2 className="h-4 w-4" /></button>
                </>
              ) : null}
            </div>

            <section id="comentarios-noticia" className="mt-[30px] border-t border-[#E6E9F2] px-5 pt-6">
              <h2 className="mb-3.5 text-lg font-semibold">Comentários</h2>
              <CommentThread
                fill
                comments={journalThreads(article.comments, currentUser.name, canManage)}
                reveal={reveal}
                onLike={(id) => toggleJournalCommentLike(article.id, id, currentUser.name)}
                onDelete={(id) => { if (!window.confirm('Excluir este comentário?')) return; deleteJournalComment(article.id, id); }}
                onReply={startReply}
              />
              {reply ? <ReplyChip name={reply.name} onCancel={cancelReply} /> : null}
              <CommentComposer value={comment} placeholder="Escreva um comentário…" label="Enviar comentário" hold={Boolean(reply && comment.trim() === `@${reply.name.split(' ')[0] || reply.name}`)} onChange={setComment} onSend={(text, media) => sendComment(text, media)} />
            </section>
          </div>
        </article>
    </PageFrame>
      {canManage ? (
        <JournalEditor
          open={editing}
          article={article}
          author={currentUser.name}
          onOpenChange={setEditing}
        />
      ) : null}
      <JournalShareDialog article={article} open={shareOpen} onOpenChange={setShareOpen} onShared={() => { setShareOpen(false); navigate('/'); }} />
    </>
  );
};
