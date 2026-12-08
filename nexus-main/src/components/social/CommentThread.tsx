import { EmojiText } from '@/components/Emoji';
import { FileText, Heart, MoreHorizontal, Pause, Play, Reply, Star, Trash2 } from 'lucide-react';
import { useEffect, useState, type FC } from 'react';
import { forgetSticker, keepSticker, stickerIsSaved } from '@/lib/stickers';
import { SpeedButton, useAudioRate } from './AudioSpeed';
import { ZoomImage } from './PhotoGallery';
import type { CommentMedia } from './types';

const BARS = [8, 14, 10, 18, 12, 20, 9, 16, 13, 19, 7, 15, 11, 17, 8, 12, 18, 10, 14, 9];

export type ThreadComment = {
  id: string;
  author: string;
  avatar?: string;
  body: string;
  time: string;
  timeTitle: string;
  likes: number;
  liked: boolean;
  media?: CommentMedia[];
  canDelete: boolean;
  saveStickers: boolean;
  replies: ThreadComment[];
};

export function commentClock(label: string, createdAt?: string) {
  if (createdAt) {
    const date = new Date(createdAt);
    if (!Number.isNaN(date.getTime())) {
      return {
        time: date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        timeTitle: date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
      };
    }
  }
  const parts = label.split(', ');
  if (parts.length === 2 && parts[1]) return { time: parts[1], timeTitle: label };
  return { time: label, timeTitle: label };
}

export const ReplyChip: FC<{ name: string; onCancel: () => void }> = ({ name, onCancel }) => (
  <div className="mb-2 flex items-center justify-between gap-2 rounded-[14px] bg-[#f6f3ff] py-1.5 pr-1.5 pl-3.5 text-[12.5px] font-semibold text-[#4f33b8]">
    <span>Respondendo a <b className="font-extrabold">{name}</b></span>
    <button type="button" aria-label="Cancelar resposta" onClick={onCancel} className="grid h-7 w-7 place-items-center rounded-full text-[18px] leading-none text-[#8a85a0] hover:bg-white hover:text-[#6644e0]">×</button>
  </div>
);

export const CommentThread: FC<{
  comments: ThreadComment[];
  reveal?: { id: string; tick: number } | null;
  onLike: (id: string) => void;
  onDelete: (id: string) => void;
  onReply: (rootId: string, author: string) => void;
}> = ({ comments, reveal, onLike, onDelete, onReply }) => {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [menu, setMenu] = useState<string | null>(null);

  useEffect(() => {
    if (!reveal) return;
    setOpen((current) => ({ ...current, [reveal.id]: true }));
  }, [reveal]);

  useEffect(() => {
    if (!menu) return;
    const close = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-comment-menu]')) return;
      setMenu(null);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menu]);

  if (comments.length === 0) return <p className="px-0.5 py-1.5 text-[13.5px] text-[#8a85a0]">Nenhum comentário ainda.</p>;

  return (
    <div>
      {comments.map((comment) => (
        <CommentRow key={comment.id} comment={comment} rootId={comment.id} nested={false} open={Boolean(open[comment.id])} menu={menu} onToggle={() => setOpen((current) => ({ ...current, [comment.id]: !current[comment.id] }))} onMenu={setMenu} onLike={onLike} onDelete={onDelete} onReply={onReply} />
      ))}
    </div>
  );
};

const CommentRow: FC<{
  comment: ThreadComment;
  rootId: string;
  nested: boolean;
  open: boolean;
  menu: string | null;
  onToggle: () => void;
  onMenu: (id: string | null) => void;
  onLike: (id: string) => void;
  onDelete: (id: string) => void;
  onReply: (rootId: string, author: string) => void;
}> = ({ comment, rootId, nested, open, menu, onToggle, onMenu, onLike, onDelete, onReply }) => {
  const count = comment.replies.length;
  const menuOpen = menu === comment.id;
  return (
    <div className={`group relative flex gap-2.5 ${nested ? 'py-1.5' : 'py-2'}`}>
      <Avatar name={comment.author} src={comment.avatar} small={nested} />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
        <div className="max-w-full rounded-[6px_18px_18px_18px] bg-[#f6f5fa] px-3.5 pt-2 pb-[9px]">
          <div className="flex items-baseline gap-2">
            <b className="text-[13px] font-bold text-[#1f1b2e]">{comment.author}</b>
            <time title={comment.timeTitle} className="cursor-default text-[11.5px] text-[#8a85a0]">{comment.time}</time>
          </div>
          {comment.body ? <CommentBody text={comment.body} /> : null}
          <CommentMediaBlock media={comment.media} saveStickers={comment.saveStickers} />
        </div>
        <div className="ml-0.5 flex items-center gap-0.5">
          <button type="button" aria-label={comment.liked ? `Descurtir, ${comment.likes}` : `Curtir, ${comment.likes}`} aria-pressed={comment.liked} onClick={() => onLike(comment.id)} className={`inline-flex h-[26px] items-center gap-[5px] rounded-full px-[9px] text-[12px] font-semibold ${comment.liked ? 'bg-[#f6f3ff] text-[#6644e0]' : 'text-[#8a85a0] hover:bg-[#f6f3ff] hover:text-[#4f33b8]'}`}>
            <Heart className="h-3.5 w-3.5" fill={comment.liked ? 'currentColor' : 'none'} />
            <span>{comment.likes}</span>
          </button>
          <button type="button" onClick={() => onReply(rootId, comment.author)} className="inline-flex h-[26px] items-center gap-[5px] rounded-full px-[9px] text-[12px] font-semibold text-[#8a85a0] hover:bg-[#f6f3ff] hover:text-[#4f33b8]">
            <Reply className="h-3.5 w-3.5" />
            Responder
          </button>
          {comment.canDelete ? (
            <div className="relative" data-comment-menu>
              <button type="button" aria-label="Mais opções" aria-expanded={menuOpen} onClick={() => onMenu(menuOpen ? null : comment.id)} className={`grid h-[26px] w-[26px] place-items-center rounded-full text-[#8a85a0] opacity-0 transition hover:bg-[#f6f3ff] hover:text-[#6644e0] focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100 ${menuOpen ? 'opacity-100' : ''}`}>
                <MoreHorizontal className="h-4 w-4" />
              </button>
              {menuOpen ? (
                <div className="absolute top-[calc(100%+4px)] left-0 z-20 min-w-[130px] rounded-[14px] bg-white p-[5px] shadow-[10px_10px_24px_#d8d2ee,-6px_-6px_18px_#fff,0_0_0_1px_#e8e4f4]">
                  <button type="button" onClick={() => { onMenu(null); onDelete(comment.id); }} className="flex w-full items-center gap-2 rounded-[10px] px-2.5 py-2 text-left text-[13px] font-semibold text-[#e5484d] hover:bg-[#fff1f1]">
                    <Trash2 className="h-[15px] w-[15px]" />
                    Excluir
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
        {count > 0 ? (
          <button type="button" onClick={onToggle} className="ml-0.5 inline-flex items-center gap-2.5 px-0.5 py-1 text-[12px] font-semibold text-[#8a85a0] hover:text-[#4f33b8]">
            <span className="h-px w-6 bg-[#d8d2ee]" />
            {open ? 'Ocultar respostas' : `Ver ${count} ${count === 1 ? 'resposta' : 'respostas'}`}
          </button>
        ) : null}
        {count > 0 && open ? (
          <div className="w-full">
            {comment.replies.map((reply) => (
              <CommentRow key={reply.id} comment={reply} rootId={rootId} nested open={false} menu={menu} onToggle={() => undefined} onMenu={onMenu} onLike={onLike} onDelete={onDelete} onReply={onReply} />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
};

function Avatar({ name, src, small }: { name: string; src?: string; small?: boolean }) {
  const size = small ? 'h-7 w-7 text-[10px]' : 'h-[34px] w-[34px] text-[11px]';
  if (src) return <img src={src} alt="" className={`${size} shrink-0 rounded-full bg-[#ece6ff] object-cover`} />;
  const letters = name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('');
  return <span className={`${size} grid shrink-0 place-items-center rounded-full bg-[#ece6ff] font-bold text-[#4f33b8]`}>{letters}</span>;
}

function CommentBody({ text }: { text: string }) {
  const parts = text.split(/(@[^\s@]+)/g);
  return (
    <p className="mt-0.5 text-[14px] leading-[1.45] break-words whitespace-pre-wrap text-[#4a4560]">
      {parts.map((part, index) => (part.startsWith('@') ? <span key={index} className="font-bold text-[#6644e0]">{part}</span> : <EmojiText key={index} text={part} />))}
    </p>
  );
}

function CommentMediaBlock({ media, saveStickers }: { media?: CommentMedia[]; saveStickers: boolean }) {
  if (!media?.length) return null;
  const files = media.filter((item) => item.kind === 'audio' || item.kind === 'document');
  const visuals = media.filter((item) => item.kind !== 'audio' && item.kind !== 'document');
  return (
    <>
      {files.length ? (
        <div className="mt-1.5 flex flex-col gap-1.5">
          {files.map((item) => item.kind === 'audio'
            ? <CommentAudio key={item.url} url={item.url} />
            : <a key={item.url} href={item.url} download={item.name} className="inline-flex w-fit max-w-full items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm text-[#4a4560] shadow-[0_0_0_1px_#e8e4f4]"><FileText className="h-4 w-4 shrink-0 text-[#6644e0]" />{item.name || 'Arquivo'}</a>)}
        </div>
      ) : null}
      {visuals.length ? (
        <div className="mt-1.5 flex flex-wrap gap-2">
          {visuals.map((item) => (
            <div key={item.url} className="relative inline-block">
              {item.kind === 'video' ? (
                <video src={item.url} controls className="max-h-48 max-w-full rounded-xl bg-black" />
              ) : (
                <span className={`inline-block overflow-hidden rounded-xl bg-[#ece6ff] ${item.kind === 'image' ? 'max-h-60 max-w-full' : 'h-28 w-28'}`}>
                  <ZoomImage src={item.url} alt={item.kind === 'gif' ? 'GIF' : item.kind === 'sticker' ? 'Figurinha' : 'Foto'} className={`${item.kind === 'image' ? 'max-h-60 max-w-full' : 'h-28 w-28'} object-contain`} />
                </span>
              )}
              {item.kind === 'sticker' && saveStickers ? <SaveSticker url={item.url} /> : null}
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}

function clock(seconds: number) {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function finiteAudio(value: number) {
  return Number.isFinite(value) && value > 0 && value < 1e7 ? value : 0;
}

const CommentAudio: FC<{ url: string }> = ({ url }) => {
  const { ref, rate, cycle, apply } = useAudioRate();
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [at, setAt] = useState(0);

  useEffect(() => () => {
    const audio = ref.current;
    if (!audio) return;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }, [ref]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      const audio = ref.current;
      if (audio) setAt(audio.currentTime || 0);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, ref]);

  const progress = duration > 0 ? Math.min(1, at / duration) : 0;
  const left = Math.max(0, duration - at);
  const played = Math.round(progress * BARS.length);

  return (
    <div className="flex w-[min(320px,72vw)] items-center gap-2 rounded-full bg-white py-[5px] pr-3 pl-[5px] shadow-[0_0_0_1px_#e8e4f4]">
      <audio
        ref={ref}
        src={url}
        preload="metadata"
        className="hidden"
        onLoadedMetadata={(event) => {
          const audio = event.currentTarget;
          const known = finiteAudio(audio.duration);
          if (known) { setDuration(known); return; }
          const unlock = () => {
            audio.removeEventListener('durationchange', unlock);
            const next = finiteAudio(audio.duration);
            if (next) {
              if (audio.paused) audio.currentTime = 0;
              setDuration(next);
            }
          };
          audio.addEventListener('durationchange', unlock);
          try { audio.currentTime = 1e101; } catch { /* o navegador informa a duração no próximo evento */ }
        }}
        onTimeUpdate={(event) => setAt(event.currentTarget.currentTime)}
        onEnded={() => { setPlaying(false); setAt(0); }}
      />
      <button
        type="button"
        aria-label={playing ? 'Pausar' : 'Reproduzir'}
        onClick={() => {
          const audio = ref.current;
          if (!audio) return;
          if (playing) {
            audio.pause();
            setPlaying(false);
            return;
          }
          apply();
          void audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
        }}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#6644e0] text-white shadow-none hover:bg-[#4f33b8]"
      >
        {playing ? <Pause className="h-3.5 w-3.5" fill="currentColor" /> : <Play className="h-3.5 w-3.5" fill="currentColor" />}
      </button>
      <span className="relative flex h-6 flex-1 items-center gap-0.5">
        <span className="pointer-events-none absolute top-0 bottom-0 z-[1] w-0.5 rounded-full bg-[#4600f3] shadow-[0_0_0_2px_#fff]" style={{ left: `${progress * 100}%`, opacity: playing || at > 0.05 ? 1 : 0 }} />
        {BARS.map((height, index) => (
          <i key={index} className={`block min-h-1 flex-1 rounded-sm ${index < played ? 'bg-[#6644e0]' : 'bg-[#d9ccff]'}`} style={{ height }} />
        ))}
      </span>
      <span className="min-w-[30px] text-right text-[11.5px] font-semibold text-[#8a85a0] tabular-nums">{clock(playing || at > 0 ? left : duration)}</span>
      <SpeedButton rate={rate} onCycle={cycle} />
    </div>
  );
};

const SaveSticker: FC<{ url: string }> = ({ url }) => {
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let current = true;
    void stickerIsSaved(url).then((value) => { if (current) setSaved(value); }).catch(() => undefined);
    return () => { current = false; };
  }, [url]);
  return (
    <button
      type="button"
      aria-pressed={saved}
      disabled={busy}
      aria-label={saved ? 'Remover figurinha salva' : 'Salvar figurinha'}
      className={`absolute top-0.5 right-0.5 grid h-6 w-6 place-items-center text-[#6644e0] drop-shadow-[0_0_1px_rgba(255,255,255,0.9)] ${saved ? 'opacity-100' : 'opacity-80'}`}
      onClick={() => {
        if (busy) return;
        const next = !saved;
        setBusy(true);
        void (next ? keepSticker(url) : forgetSticker(url)).then(() => setSaved(next)).catch(() => undefined).finally(() => setBusy(false));
      }}
    >
      <Star className="h-3.5 w-3.5" strokeWidth={2.25} fill={saved ? 'currentColor' : 'none'} />
    </button>
  );
};
