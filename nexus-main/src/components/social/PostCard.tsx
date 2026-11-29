import { Emoji } from '@/components/Emoji';
import { MOODS } from '@/components/shell/TeamMood';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Award, FileText, Lock, MoreHorizontal } from 'lucide-react';
import { PhotoGallery, ZoomImage } from './PhotoGallery';
import { ReadMore } from './ReadMore';
import { useEffect, useRef, useState, type FC, type ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { AnnouncementPost } from './AnnouncementPost';
import { Comments } from './Comments';
import { EventPost } from './EventPost';
import { PollPost } from './PollPost';
import { PostActions } from './PostActions';
import { RecognitionPost } from './RecognitionPost';
import type { CommentMedia, PostBlock, SocialPost } from './types';

const AudioClip: FC<{ url: string; start: number; duration?: number }> = ({ url, start, duration }) => {
  const ref = useRef<HTMLAudioElement>(null);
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
  }, [start, duration]);
  return <audio ref={ref} src={url} controls preload="metadata" className="w-full" />;
};

const PostFlow: FC<{ blocks: PostBlock[]; domId: string; post: SocialPost; onVote: (optionId: string) => void }> = ({ blocks, domId, post, onVote }) => {
  const postId = post.id;
  const pieces: ReactElement[] = [];
  let row: { url: string; display: 'sticker' | 'gif'; index: number }[] = [];
  const flush = () => {
    if (!row.length) return;
    const items = row;
    row = [];
    pieces.push(
      <div key={`${domId}-linha-${pieces.length}`} className="flex flex-wrap items-end gap-2">
        {items.map((item) => (
          <span key={`${postId}-imagem-${item.index}`} className="inline-grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#F5F1FF]">
            <ZoomImage src={item.url} alt={item.display === 'gif' ? 'GIF' : 'Figurinha'} className="h-24 w-24 object-contain" />
          </span>
        ))}
      </div>,
    );
  };
  blocks.forEach((block, index) => {
    if (block.type === 'text') {
      if (!block.text.trim()) {
        const breaks = block.text.match(/\n/g)?.length ?? 0;
        const blanks = Math.max(0, breaks - 1);
        flush();
        if (blanks > 0) pieces.push(<div key={`${domId}-vazio-${index}`} style={{ height: blanks * 22 }} />);
        return;
      }
      flush();
      pieces.push(<ReadMore key={`${domId}-texto-${index}`} id={`${domId}-texto-${index}`} text={block.text} className="ml-[62px] text-[14.5px] leading-relaxed text-[#3a3552] max-[520px]:ml-0" />);
      return;
    }
    if (block.type === 'image' && (block.display === 'sticker' || block.display === 'gif')) {
      row.push({ url: block.url, display: block.display, index });
      return;
    }
    flush();
    if (block.type === 'image') {
      pieces.push(<ZoomImage key={`${postId}-imagem-${index}`} src={block.url} className="block h-auto max-h-[420px] w-full rounded-[12px] bg-[#F6F4FC] object-contain" />);
      return;
    }
    if (block.type === 'video') {
      pieces.push(<video key={`${postId}-video-${index}`} src={block.url} controls preload="metadata" playsInline className="max-h-[420px] w-full rounded-xl bg-black" />);
      return;
    }
    if (block.type === 'audio') {
      pieces.push(
        <div key={`${postId}-audio-${index}`} className="rounded-xl border border-border px-3 py-2">
          <AudioClip url={block.url} start={block.start ?? 0} duration={block.duration} />
        </div>,
      );
      return;
    }
    if (block.type === 'document') {
      pieces.push(
        <a key={`${postId}-arquivo-${index}`} href={block.url} download={block.name} className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm text-foreground">
          <FileText className="h-4 w-4 text-primary" />
          {block.name}
        </a>,
      );
      return;
    }
    if (block.type === 'poll') {
      pieces.push(<PollPost key={`${postId}-enquete-${index}`} post={post} onVote={onVote} expandId={`${domId}-enquete`} />);
    }
  });
  flush();
  return <div className="mt-2 flex flex-col gap-1">{pieces}</div>;
};

const kindLabel: Partial<Record<SocialPost['kind'], string>> = {
  leadership: 'Liderança',
  announcement: 'Comunicado',
  recognition: 'Reconhecimento',
  poll: 'Enquete',
  event: 'Evento',
};

export const PostCard: FC<{
  post: SocialPost;
  commentDraft: string;
  onCommentDraft: (value: string) => void;
  onLike: () => void;
  onReact?: (kind: 'like' | 'love') => void;
  onToggleSave?: () => void;
  onShare: () => void;
  onToggleComments: () => void;
  onAddComment: (replyTo?: string) => void;
  onLikeComment: (commentId: string) => void;
  onVote: (optionId: string) => void;
  onDelete?: () => void;
  onSaveEdit?: (draft: { body: string; bannerTitle?: string }) => void | Promise<void>;
  canDeleteComment?: (commentId: string) => boolean;
  onDeleteComment?: (commentId: string) => void;
  pendingMedia?: CommentMedia[];
  onMedia?: (media: CommentMedia[]) => void;
  onFile?: (file: File) => void;
  onPasteFile?: (file: File) => void;
  onGifFile?: (file: File) => void;
  onAudioFile?: (file: File) => void;
  onAddMedia?: (media: CommentMedia) => void;
  repost?: { name: string; avatar: string; note: string };
  anchorId?: string;
  preview?: boolean;
}> = ({ post, commentDraft, onCommentDraft, onLike, onReact, onToggleSave, onShare, onToggleComments, onAddComment, onLikeComment, onVote, onDelete, onSaveEdit, canDeleteComment, onDeleteComment, pendingMedia, onMedia, onFile, onGifFile, onPasteFile, onAudioFile, onAddMedia, repost, anchorId }) => {
  const plain = post.kind === 'text' || post.kind === 'image' || post.kind === 'leadership';
  const domId = anchorId ?? post.id;
  const composed = post.kind === 'recognition' || post.kind === 'announcement';
  const rawBlocks = post.blocks ?? [];
  const inlinePoll = rawBlocks.some((block) => block.type === 'poll');
  const blocks = inlinePoll ? rawBlocks : rawBlocks.filter((block) => !(post.kind === 'poll' && block.type === 'text'));
  const blockUrls = new Set(rawBlocks.flatMap((block) => block.type === 'video' || block.type === 'audio' || block.type === 'document' ? [block.url] : []));
  const decorations = composed ? blocks.filter((block) => block.type === 'image' && block.display) : [];
  const mood = MOODS.find((item) => item.emoji === post.mood);
  const recognition = post.kind === 'recognition';
  const area = [!recognition && kindLabel[post.kind] ? kindLabel[post.kind] : null, post.time].filter(Boolean).join(' · ');
  const [editing, setEditing] = useState(false);
  const [editBody, setEditBody] = useState(post.body);
  const [editTitle, setEditTitle] = useState(post.bannerTitle ?? '');
  const [savingEdit, setSavingEdit] = useState(false);

  return (
      <article id={domId} className="unica-surface p-5">
      {repost ? (
        <div className="mb-3 flex items-center gap-2 text-[12px] text-muted-foreground">
          <img src={repost.avatar} alt="" className="h-6 w-6 rounded-full bg-muted" />
          <span><span className="font-medium text-foreground">{repost.name}</span> republicou</span>
        </div>
      ) : null}
      {repost?.note ? <p className="mb-3 text-[13.5px] leading-6">{repost.note}</p> : null}
      <header className="flex items-center gap-3.5">
        <span className="relative shrink-0">
          <img src={post.avatar} alt="" className="h-12 w-12 rounded-full bg-[#ece6ff] object-cover shadow-[4px_4px_10px_#d8d2ee,-3px_-3px_8px_#fff]" />
          {mood ? (
            <span className="absolute -right-1 -bottom-1 grid h-6 w-6 place-items-center rounded-full bg-white shadow-[2px_2px_5px_#d8d2ee,0_0_0_1px_#e8e4f4]" title={mood.label}>
              <Emoji emoji={mood.emoji} className="h-3.5 w-3.5" />
            </span>
          ) : null}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15.5px] font-bold tracking-tight text-[#1f1b2e]">{post.author}</p>
          {area ? <p className="text-[12.5px] text-[#8a85a0]">{area}</p> : null}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {post.audience === 'management' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff]">
              <Lock className="h-3.5 w-3.5 text-[#7c5cf5]" />
              Gestão
            </span>
          ) : null}
          {recognition ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff]">
              <Award className="h-3.5 w-3.5 text-[#7c5cf5]" />
              Reconhecimento
            </span>
          ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Mais ações" className={`flex h-8 w-8 items-center justify-center rounded-full hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 ${recognition ? 'text-[#827A91]' : 'text-muted-foreground'}`}>
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={onShare}>Compartilhar</DropdownMenuItem>
            {onSaveEdit && !repost ? (
              <DropdownMenuItem onSelect={() => {
                setEditBody(post.body);
                setEditTitle(post.bannerTitle ?? '');
                setEditing(true);
              }}>
                Editar
              </DropdownMenuItem>
            ) : null}
            {onDelete ? (
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onSelect={() => {
                  window.setTimeout(() => onDelete(), 0);
                }}
              >
                Excluir
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
        </div>
      </header>

      {editing && onSaveEdit ? (
        <form
          className="mt-3 space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (savingEdit) return;
            setSavingEdit(true);
            void Promise.resolve(onSaveEdit({ body: editBody.trim(), bannerTitle: editTitle.trim() || undefined }))
              .then(() => setEditing(false))
              .finally(() => setSavingEdit(false));
          }}
        >
          <input value={editTitle} onChange={(event) => setEditTitle(event.target.value)} className="w-full rounded-lg border bg-background px-3 py-2 text-sm" placeholder="Título (opcional)" />
          <textarea value={editBody} onChange={(event) => setEditBody(event.target.value)} className="min-h-[88px] w-full rounded-lg border bg-background px-3 py-2 text-sm" />
          <div className="flex gap-2">
            <button type="submit" disabled={savingEdit} className="rounded-lg bg-primary px-3 py-1.5 text-sm text-primary-foreground">{savingEdit ? 'Salvando...' : 'Salvar'}</button>
            <button type="button" className="rounded-lg px-3 py-1.5 text-sm text-muted-foreground" onClick={() => setEditing(false)}>Cancelar</button>
          </div>
        </form>
      ) : !composed && blocks.length > 0 ? (
        <PostFlow blocks={blocks} domId={domId} post={post} onVote={onVote} />
      ) : (
        <>
          {plain && post.body ? <div className="mt-3.5 ml-[62px] max-[520px]:ml-0"><ReadMore id={`${domId}-texto`} text={post.body} className="text-[14.5px] leading-relaxed text-[#3a3552]" /></div> : null}
          {post.kind !== 'announcement' && post.kind !== 'recognition' && post.images && post.images.length > 0 ? <PhotoGallery images={post.images} /> : post.kind === 'image' && post.image ? <ZoomImage src={post.image} className="mt-3 h-auto max-h-[420px] w-full rounded-[12px] bg-[#F6F4FC] object-contain" /> : null}
        </>
      )}
      {decorations.length > 0 && !composed ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {decorations.map((block, index) => (
            block.type === 'image' ? <ZoomImage key={`${post.id}-extra-${index}`} src={block.url} alt={block.display === 'gif' ? 'GIF' : 'Figurinha'} className="h-24 w-24 rounded-xl bg-[#F5F1FF] object-contain" /> : null
          ))}
        </div>
      ) : null}
      {post.kind === 'leadership' && post.image ? <ZoomImage src={post.image} className="mt-3 max-h-80 w-full rounded-[12px] object-cover" /> : null}
      {!composed ? (post.attachments?.length ? post.attachments : post.attachment ? [post.attachment] : []).filter((item) => !item.url || !blockUrls.has(item.url)).map((item, index) => (
        <div key={`${item.url ?? item.name}-${index}`}>
          {item.type === 'video' && item.url ? <video src={item.url} controls preload="metadata" className="mt-3 max-h-[420px] w-full rounded-xl bg-black" /> : null}
          {item.type === 'audio' && item.url ? (
            <div className="mt-3 rounded-xl border border-border px-3 py-2">
              <AudioClip url={item.url} start={item.start ?? 0} duration={item.duration} />
            </div>
          ) : null}
          {item.type === 'document' ? (
            item.url ? (
              <a href={item.url} download={item.name} className="mt-3 inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm text-foreground">
                <FileText className="h-4 w-4 text-primary" />
                {item.name}
              </a>
            ) : (
              <p className="mt-3 inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm">
                <FileText className="h-4 w-4 text-primary" />
                {item.name}
              </p>
            )
          ) : null}
        </div>
      )) : null}

      {post.kind === 'announcement' ? <AnnouncementPost post={post} expandId={`${domId}-noticia`} onVote={onVote} /> : null}
      {post.kind === 'recognition' ? <RecognitionPost post={post} expandId={`${domId}-reconhecimento`} onVote={onVote} /> : null}
      {!inlinePoll && post.kind === 'poll' ? <PollPost post={post} onVote={onVote} expandId={`${domId}-enquete`} /> : null}
      {!inlinePoll && post.kind !== 'poll' && !composed && post.poll && post.poll.length > 0 ? <PollPost post={post} onVote={onVote} optionsOnly expandId={`${domId}-enquete`} /> : null}
      {post.kind === 'event' ? <EventPost post={post} expandId={`${domId}-evento`} /> : null}

      {repost ? (
        <Link to={`/publicacao/${post.id}`} className="mt-3 block text-sm font-medium text-primary">Ver publicação original</Link>
      ) : null}
      <PostActions post={post} tone={recognition ? 'recognition' : 'default'} onLike={onLike} onReact={onReact} onToggleSave={onToggleSave} onComment={onToggleComments} onShare={onShare} />
      {post.commentsOpen ? (
        <Comments
          inputId={`comentario-${domId}`}
          comments={post.comments}
          draft={commentDraft}
          onDraft={onCommentDraft}
          onSubmit={onAddComment}
          onLike={onLikeComment}
          pendingMedia={pendingMedia}
          onMedia={onMedia}
          onFile={onFile}
          onGifFile={onGifFile}
          onPasteFile={onPasteFile}
          onAudioFile={onAudioFile}
          onAddMedia={onAddMedia}
          canDelete={canDeleteComment}
          onDelete={onDeleteComment}
        />
      ) : null}
    </article>
  );
};
