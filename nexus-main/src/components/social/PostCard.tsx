import { Emoji } from '@/components/Emoji';
import { MOODS } from '@/components/shell/TeamMood';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Award, FileText, Lock, Megaphone, MoreHorizontal } from 'lucide-react';
import { photoSrc } from '@/lib/photoSrc';
import { shownAvatar, useLivePhoto } from '@/lib/session';
import { useTeamDirectory } from '@/lib/useTeamDirectory';
import { FeedPhoto, PhotoGallery, ZoomImage } from './PhotoGallery';
import { shownBesideMedia } from './composerBreak';
import { ReadMore } from './ReadMore';
import { WaveAudio } from './WaveAudio';
import { useState, type FC, type ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { AnnouncementPost } from './AnnouncementPost';
import { Comments, type CommentSlot } from './Comments';
import { EventPost } from './EventPost';
import { PollPost } from './PollPost';
import { PostActions } from './PostActions';
import { RecognitionPost } from './RecognitionPost';
import { CreatePost, type NewPostDraft } from './CreatePost';
import type { CommentDraft, PostBlock, SocialPost } from './types';

const PostFlow: FC<{ blocks: PostBlock[]; domId: string; post: SocialPost; onVote: (optionId: string) => void }> = ({ blocks, domId, post, onVote }) => {
  const postId = post.id;
  const pieces: ReactElement[] = [];
  let row: { url: string; display: 'sticker' | 'gif'; index: number }[] = [];
  const flush = () => {
    if (!row.length) return;
    const items = row;
    row = [];
    pieces.push(
      <div key={`${domId}-linha-${pieces.length}`} className="flex w-full flex-wrap items-end gap-2">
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
      const previous = blocks[index - 1];
      const next = blocks[index + 1];
      const shown = shownBesideMedia(block.text, Boolean(next && next.type !== 'text'), Boolean(previous && previous.type !== 'text'));
      if (!shown.trim()) {
        const breaks = shown.match(/\n/g)?.length ?? 0;
        flush();
        if (breaks > 0) pieces.push(<div key={`${domId}-vazio-${index}`} style={{ height: breaks * 22 }} />);
        return;
      }
      flush();
      pieces.push(<ReadMore key={`${domId}-texto-${index}`} id={`${domId}-texto-${index}`} text={shown} className="text-[14.5px] leading-relaxed text-[#3a3552]" />);
      return;
    }
    if (block.type === 'image' && (block.display === 'sticker' || block.display === 'gif')) {
      row.push({ url: block.url, display: block.display, index });
      return;
    }
    flush();
    if (block.type === 'image') {
      pieces.push(<FeedPhoto key={`${postId}-imagem-${index}`} src={block.url} className="rounded-[12px]" />);
      return;
    }
    if (block.type === 'video') {
      pieces.push(<video key={`${postId}-video-${index}`} src={photoSrc(block.url)} controls preload="metadata" playsInline className="block h-auto max-h-[420px] w-full rounded-xl bg-black object-contain" />);
      return;
    }
    if (block.type === 'audio') {
      pieces.push(<WaveAudio key={`${postId}-audio-${index}`} url={block.url} start={block.start ?? 0} duration={block.duration} />);
      return;
    }
    if (block.type === 'document') {
      pieces.push(
        <a key={`${postId}-arquivo-${index}`} href={photoSrc(block.url)} download={block.name} className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm text-foreground">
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
  onLike: () => void;
  onReact?: (kind: 'like' | 'love') => void;
  onToggleSave?: () => void;
  onShare: () => void;
  onToggleComments: () => void;
  onAddComment: (replyTo?: string, draft?: CommentDraft) => void | boolean | Promise<void | boolean>;
  onLikeComment: (commentId: string) => void;
  onVote: (optionId: string) => void;
  onDelete?: () => void;
  onSaveEdit?: (draft: NewPostDraft) => void | Promise<void>;
  canDeleteComment?: (commentId: string) => boolean;
  onDeleteComment?: (commentId: string) => void;
  onFile?: (file: File) => void;
  onPasteFile?: (file: File) => void;
  onGifFile?: (file: File) => void;
  onAudioFile?: (file: File) => void;
  onSlot?: (slot: CommentSlot | null) => void;
  repost?: { name: string; avatar: string; note: string };
  anchorId?: string;
  preview?: boolean;
}> = ({ post, onLike, onReact, onToggleSave, onShare, onToggleComments, onAddComment, onLikeComment, onVote, onDelete, onSaveEdit, canDeleteComment, onDeleteComment, onFile, onGifFile, onPasteFile, onAudioFile, onSlot, repost, anchorId }) => {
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
  const announcement = post.kind === 'announcement';
  const area = [!recognition && !announcement && kindLabel[post.kind] ? kindLabel[post.kind] : null, post.time].filter(Boolean).join(' · ');
  const [editing, setEditing] = useState(false);
  useLivePhoto();
  useTeamDirectory();
  const face = shownAvatar(post.authorId, post.author, post.avatar);

  return (
      <article id={domId} className="unica-surface p-5">
      {repost ? (
        <div className="mb-3 flex items-center gap-2 text-[12px] text-muted-foreground">
          {shownAvatar(undefined, repost.name, repost.avatar) ? <img src={shownAvatar(undefined, repost.name, repost.avatar)} alt="" className="h-6 w-6 rounded-full bg-muted" /> : <span className="grid h-6 w-6 place-items-center rounded-full bg-[#ece6ff] text-[9px] font-bold text-[#4f33b8]">{repost.name.slice(0, 1)}</span>}
          <span><span className="font-medium text-foreground">{repost.name}</span> republicou</span>
        </div>
      ) : null}
      {repost?.note ? <p className="mb-3 text-[13.5px] leading-6">{repost.note}</p> : null}
      <header className="flex items-center gap-3.5">
        <span className="relative shrink-0">
          {face ? <img src={face} alt="" className="h-12 w-12 rounded-full bg-[#ece6ff] object-cover shadow-[4px_4px_10px_#d8d2ee,-3px_-3px_8px_#fff]" /> : <span className="grid h-12 w-12 place-items-center rounded-full bg-[#ece6ff] text-sm font-bold text-[#4f33b8] shadow-[4px_4px_10px_#d8d2ee,-3px_-3px_8px_#fff]">{post.author.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('')}</span>}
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
          {announcement ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff]">
              <Megaphone className="h-3.5 w-3.5 text-[#7c5cf5]" />
              Comunicado
            </span>
          ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Mais ações" className={`flex h-8 w-8 items-center justify-center rounded-full hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 ${recognition || announcement ? 'text-[#827A91]' : 'text-muted-foreground'}`}>
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={onShare}>Compartilhar</DropdownMenuItem>
            {onSaveEdit && !repost ? (
              <DropdownMenuItem onSelect={() => setEditing(true)}>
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
        <CreatePost
          key={post.id}
          revision={post}
          onCancel={() => setEditing(false)}
          onPublish={async (draft) => {
            await onSaveEdit(draft);
            setEditing(false);
          }}
        />
      ) : !composed && blocks.length > 0 ? (
        <PostFlow blocks={blocks} domId={domId} post={post} onVote={onVote} />
      ) : (
        <>
          {plain && post.body ? <div className="mt-3.5 ml-[62px] max-[520px]:ml-0"><ReadMore id={`${domId}-texto`} text={post.body} className="text-[14.5px] leading-relaxed text-[#3a3552]" /></div> : null}
          {post.kind !== 'announcement' && post.kind !== 'recognition' && post.images && post.images.length > 0 ? <PhotoGallery images={post.images} /> : post.kind === 'image' && post.image ? <FeedPhoto src={post.image} className="mt-3 rounded-[12px]" /> : null}
        </>
      )}
      {editing ? null : (
      <>
      {decorations.length > 0 && !composed ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {decorations.map((block, index) => (
            block.type === 'image' ? <ZoomImage key={`${post.id}-extra-${index}`} src={block.url} alt={block.display === 'gif' ? 'GIF' : 'Figurinha'} className="h-24 w-24 rounded-xl bg-[#F5F1FF] object-contain" /> : null
          ))}
        </div>
      ) : null}
      {post.kind === 'leadership' && post.image ? <FeedPhoto src={post.image} className="mt-3 rounded-[12px]" /> : null}
      {!composed ? (post.attachments?.length ? post.attachments : post.attachment ? [post.attachment] : []).filter((item) => !item.url || !blockUrls.has(item.url)).map((item, index) => (
        <div key={`${item.url ?? item.name}-${index}`}>
          {item.type === 'video' && item.url ? <video src={photoSrc(item.url)} controls preload="metadata" playsInline className="mt-3 block h-auto max-h-[420px] w-full rounded-xl bg-black object-contain" /> : null}
          {item.type === 'audio' && item.url ? <div className="mt-3"><WaveAudio url={item.url} start={item.start ?? 0} duration={item.duration} /></div> : null}
          {item.type === 'document' ? (
            item.url ? (
              <a href={photoSrc(item.url)} download={item.name} className="mt-3 inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm text-foreground">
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
      {!inlinePoll && post.kind === 'poll' ? <div className="mt-2"><PollPost post={post} onVote={onVote} expandId={`${domId}-enquete`} /></div> : null}
      {!inlinePoll && post.kind !== 'poll' && !composed && post.poll && post.poll.length > 0 ? <div className="mt-2"><PollPost post={post} onVote={onVote} optionsOnly expandId={`${domId}-enquete`} /></div> : null}
      {post.kind === 'event' ? <EventPost post={post} expandId={`${domId}-evento`} /> : null}
      </>
      )}

      {repost ? (
        <Link to={`/publicacao/${post.id}`} className="mt-3 block text-sm font-medium text-primary">Ver publicação original</Link>
      ) : null}
      <PostActions post={post} tone={recognition ? 'recognition' : 'default'} onLike={onLike} onReact={onReact} onToggleSave={onToggleSave} onComment={onToggleComments} onShare={onShare} />
      {post.commentsOpen ? (
        <Comments
          inputId={`comentario-${domId}`}
          comments={post.comments}
          onSubmit={onAddComment}
          onLike={onLikeComment}
          onFile={onFile}
          onGifFile={onGifFile}
          onPasteFile={onPasteFile}
          onAudioFile={onAudioFile}
          onSlot={onSlot}
          canDelete={canDeleteComment}
          onDelete={onDeleteComment}
        />
      ) : null}
    </article>
  );
};
