import { MuralTop } from './MuralTop';
import { type FC, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { classifyFile, commentFeedPost, createFeedPost, deleteFeedComment, deleteFeedPost, likeFeedComment, likeFeedPost, loadFeed, readCachedFeed, saveFeedPost, shareFeedPost, updateFeedPost, uploadMedia, voteFeedPost, type Repost } from '@/lib/feed';
import { actor, useDemoProfile } from '@/lib/session';
import { isLeader, refreshMoods, useInstitution } from '@/lib/institution';
import { usePageSearch } from '@/lib/pageSearchContext';
import { ImageCrop } from '@/components/journal/ImageCrop';
import { AudioTrim } from './AudioTrim';
import { CreatePost, type NewPostDraft } from './CreatePost';
import { articleCover, articleSummary, getJournalArticles } from '@/data/journal';
import { useSearchParams } from 'react-router-dom';
import { ExpandProvider } from './ReadMore';
import { FeedPreview } from './FeedPreview';
import { previewVote, sameVote } from '@/lib/pollVote';
import { PostCard } from './PostCard';
import type { CommentSlot } from './Comments';
import { SharePostDialog } from './SharePostDialog';
import { RecognitionComposer } from './RecognitionComposer';
import type { CommentMedia, SocialPost } from './types';

export const SocialFeed: FC<{ mode?: 'mural' | 'recognition'; preview?: boolean }> = ({ mode = 'mural', preview = false }) => {
  const demo = useDemoProfile();
  const user = actor();
  const [params, setParams] = useSearchParams();
  const { isLeader: gestao, canRecognize } = useInstitution();
  const cached = readCachedFeed();
  const [posts, setPosts] = useState<SocialPost[]>(() => cached?.posts ?? []);
  const [reposts, setReposts] = useState<Repost[]>(() => cached?.reposts ?? []);
  const slots = useRef<Record<string, CommentSlot | null>>({});
  const waiting = useRef<Record<string, CommentMedia[]>>({});
  const [savedOnly, setSavedOnly] = useState(false);
  const query = usePageSearch().query;
  const [feedError, setFeedError] = useState(false);
  const [openCard, setOpenCard] = useState<string | null>(null);
  const [sharePost, setSharePost] = useState<SocialPost | null>(null);
  const [commentCrops, setCommentCrops] = useState<{ id: string; postId: string; file: File }[]>([]);
  const [commentAudios, setCommentAudios] = useState<{ id: string; postId: string; file: File }[]>([]);
  const feedTicket = useRef(0);
  const voteHold = useRef(new Map<string, SocialPost>());
  const likeHold = useRef(new Map<string, SocialPost>());
  const feedWarned = useRef(false);
  const newsId = mode === 'mural' ? params.get('noticia') : null;
  const news = newsId ? getJournalArticles().find((item) => item.id === newsId && item.status === 'published') : undefined;
  const journalShare = news
    ? { id: news.id, title: news.title, summary: articleSummary(news.content), href: `/announcements/${news.id}`, cover: articleCover(news) || undefined }
    : null;

  function stageCommentFile(postId: string, file: File, forced?: CommentMedia['kind']) {
    const kind: CommentMedia['kind'] = forced ?? classifyFile(file);
    const queued = { id: `${Date.now()}-${Math.random().toString(16).slice(2)}`, postId, file };
    if (kind === 'image') {
      setCommentCrops((current) => [...current, queued].slice(0, 8));
      return;
    }
    if (kind === 'audio') {
      if (file.size > 80 * 1024 * 1024) {
        toast.error('O áudio passa de 80 MB.');
        return;
      }
      setCommentAudios((current) => [...current, queued].slice(0, 8));
      return;
    }
    if (kind === 'video' && file.size > 200 * 1024 * 1024) {
      toast.error('O vídeo passa de 200 MB.');
      return;
    }
    if (kind === 'document' && file.size > 40 * 1024 * 1024) {
      toast.error('O documento passa de 40 MB.');
      return;
    }
    attachCommentFile(postId, file, kind);
  }

  function giveCommentFile(postId: string, media: CommentMedia) {
    const slot = slots.current[postId];
    if (slot) slot.add(media);
    else waiting.current[postId] = [...(waiting.current[postId] ?? []), media].slice(0, 8);
  }

  function retargetCommentFile(postId: string, from: string, to: string) {
    const slot = slots.current[postId];
    if (slot) slot.swap(from, to);
    else {
      let swapped = false;
      waiting.current[postId] = (waiting.current[postId] ?? []).map((item) => {
        if (swapped || item.url !== from) return item;
        swapped = true;
        return { ...item, url: to };
      });
    }
  }

  function forgetCommentFile(postId: string, url: string) {
    const slot = slots.current[postId];
    if (slot) slot.drop(url);
    else waiting.current[postId] = (waiting.current[postId] ?? []).filter((item) => item.url !== url);
  }

  function attachCommentFile(postId: string, file: File, kind: CommentMedia['kind']) {
    const local = URL.createObjectURL(file);
    giveCommentFile(postId, { kind, url: local, name: file.name });
    void uploadMedia(file).then((uploaded) => {
      URL.revokeObjectURL(local);
      retargetCommentFile(postId, local, uploaded.url);
    }).catch(() => {
      URL.revokeObjectURL(local);
      forgetCommentFile(postId, local);
      toast.error('Não foi possível enviar o arquivo.');
    });
  }

  useEffect(() => {
    if (!newsId) return;
    document.getElementById('novo-post')?.focus();
  }, [newsId]);

  function holdFeed() {
    feedTicket.current += 1;
  }

  useEffect(() => {
    const refresh = () => {
      const ticket = ++feedTicket.current;
      void loadFeed().then((feed) => {
        if (ticket !== feedTicket.current) return;
        feedWarned.current = false;
        setFeedError(false);
        setPosts((current) => feed.posts.map((post) => {
          const previous = current.find((item) => item.id === post.id);
          const held = voteHold.current.get(post.id);
          if (held && !sameVote(held, post)) return { ...held, commentsOpen: previous?.commentsOpen ?? held.commentsOpen };
          if (held) voteHold.current.delete(post.id);
          const liked = likeHold.current.get(post.id);
          if (liked && (liked.liked !== post.liked || liked.reaction !== post.reaction || liked.likes !== post.likes || liked.comments.some((comment, index) => comment.liked !== post.comments[index]?.liked))) {
            return { ...liked, comments: post.comments.map((comment) => {
              const held = liked.comments.find((item) => item.id === comment.id);
              return held && held.liked !== comment.liked ? { ...comment, liked: held.liked, likes: held.likes } : comment;
            }), commentsOpen: previous?.commentsOpen ?? liked.commentsOpen };
          }
          if (liked) likeHold.current.delete(post.id);
          return previous ? { ...post, commentsOpen: previous.commentsOpen } : post;
        }));
        setReposts(feed.reposts);
      }).catch(() => {
        if (ticket !== feedTicket.current) return;
        setFeedError(true);
        if (feedWarned.current) return;
        feedWarned.current = true;
        toast.error('Não foi possível abrir o mural. As publicações já carregadas foram mantidas.');
      });
    };
    refresh();
    const timer = window.setInterval(refresh, 20000);
    window.addEventListener('unica-feed-refresh', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('unica-feed-refresh', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [demo]);

  function replace(post: SocialPost) {
    setPosts((current) => current.map((item) => (item.id === post.id ? { ...post, commentsOpen: item.commentsOpen } : item)));
  }

  function reactToPost(post: SocialPost, kind: 'like' | 'love') {
    const selected = post.myReactions?.[0] ?? post.reaction ?? (post.liked ? 'like' : null);
    const same = selected === kind;
    const optimistic: SocialPost = {
      ...post,
      likes: Math.max(0, post.likes + (same ? -1 : selected ? 0 : 1)),
      liked: !same && kind === 'like',
      reaction: same ? null : kind,
      myReactions: same ? [] : [kind],
      reactors: same
        ? (post.reactors ?? []).filter((item) => (item.userId ? item.userId !== user.id : item.name !== user.name))
        : [...(post.reactors ?? []).filter((item) => (item.userId ? item.userId !== user.id : item.name !== user.name)), { name: user.name, kind, userId: user.id }],
    };
    likeHold.current.set(post.id, optimistic);
    holdFeed();
    replace(optimistic);
    void likeFeedPost(post.id, kind).then((result) => {
      likeHold.current.set(post.id, result.post);
      replace(result.post);
    }).catch(() => {
      likeHold.current.delete(post.id);
      replace(post);
      toast.error('Não foi possível registrar a reação.');
    });
  }

  async function publish(draft: NewPostDraft) {
    try {
      const result = await createFeedPost({
        body: draft.body,
        images: draft.images,
        image: draft.images?.[0],
        blocks: draft.blocks,
        attachment: draft.attachment,
        attachments: draft.attachments,
        poll: draft.poll ?? undefined,
        pollMultiple: draft.pollMultiple,
        pollShowVoters: draft.pollShowVoters,
        pollClosesAt: draft.pollClosesAt ?? undefined,
        audience: draft.audience,
        mood: draft.mood ?? undefined,
        moodAudience: draft.moodAudience,
        shareMood: draft.shareMood,
        kind: draft.kind,
        bannerTitle: draft.bannerTitle,
        journalHref: draft.journalHref,
        nonce: draft.nonce,
      });
      if (draft.mood && draft.shareMood !== false) await refreshMoods().catch(() => undefined);
      holdFeed();
      setPosts((current) => [result.post, ...current.filter((item) => item.id !== result.post.id)]);
      toast.success('Publicação enviada.');
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      toast.error(code === 'length' ? 'Cada texto pode ter até 4000 caracteres.' : code === 'blocks' ? 'A publicação pode ter até 20 blocos.' : 'Não foi possível salvar. A publicação não foi gravada.');
      throw new Error('publish');
    }
  }

  async function removePost(post: SocialPost) {
    if (!window.confirm('Excluir esta publicação?')) return;
    try {
      await deleteFeedPost(post.id);
      holdFeed();
      setPosts((current) => current.filter((item) => item.id !== post.id));
      setReposts((current) => current.filter((item) => item.originalId !== post.id));
      toast.success('Publicação excluída.');
    } catch {
      toast.error('Não foi possível excluir a publicação.');
    }
  }

  function sameAuthor(authorId: string | undefined, authorName: string) {
    if (authorId) return authorId === user.id;
    return authorName === user.name;
  }

  function foldName(value: string | undefined) {
    return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function canDelete(post: SocialPost, commentId: string) {
    const comment = post.comments.find((item) => item.id === commentId);
    if (!comment) return false;
    return sameAuthor(comment.authorId, comment.author) || sameAuthor(post.authorId, post.author) || isLeader(user);
  }

  function foldQuery(value: string) {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  function matchesQuery(post: SocialPost, extra = '') {
    const needle = foldQuery(query.trim());
    if (!needle || mode !== 'mural') return true;
    const texts = [
      post.body,
      post.author,
      post.bannerTitle ?? '',
      post.recognizedName ?? '',
      post.recognizedBy ?? '',
      extra,
      ...(post.poll ?? []).map((option) => option.label),
      ...(post.comments ?? []).map((comment) => `${comment.author}\n${comment.body}`),
      ...(post.blocks ?? []).flatMap((block) => (block.type === 'text' ? [block.text] : block.type === 'document' || block.type === 'video' || block.type === 'audio' ? [block.name] : [])),
    ];
    return foldQuery(texts.join('\n')).includes(needle);
  }

  const visiblePosts = (mode === 'recognition' ? posts.filter((post) => post.kind === 'recognition') : posts).filter((post) => (!savedOnly || post.saved) && matchesQuery(post) && (post.kind !== 'recognition' || gestao || sameAuthor(post.authorId, post.author) || (post.recognizedId ? post.recognizedId === user.id : foldName(post.recognizedName) === foldName(user.name))));
  function canRemove(post: SocialPost) {
    if (post.kind === 'recognition') return gestao;
    return sameAuthor(post.authorId, post.author) || gestao;
  }
  const visibleReposts = (mode === 'recognition'
    ? reposts.filter((repost) => posts.find((post) => post.id === repost.originalId)?.kind === 'recognition')
    : reposts
  ).filter((repost) => !savedOnly || Boolean(posts.find((post) => post.id === repost.originalId)?.saved));

  const feedCards = [
    ...visiblePosts.map((post) => ({ at: Date.parse(post.createdAt ?? '') || 0, key: post.id, post, repost: undefined as Repost | undefined })),
    ...visibleReposts.flatMap((repost) => {
      const original = posts.find((post) => post.id === repost.originalId);
      if (!original || !matchesQuery(original, `${repost.note}\n${repost.userName}`)) return [];
      return [{ at: Date.parse(repost.createdAt) || 0, key: `repost-${repost.id}`, post: original, repost }];
    }),
  ].sort((a, b) => b.at - a.at);

  function renderFeedPost(post: SocialPost, cardKey = post.id, repost?: Repost) {
    return (
      <div key={cardKey}>
        <PostCard
          anchorId={cardKey}
          post={{ ...post, commentsOpen: openCard === cardKey }}
          repost={repost ? { name: repost.userName, avatar: repost.avatar, note: repost.note } : undefined}
          onLike={() => reactToPost(post, 'like')}
          onReact={(kind) => reactToPost(post, kind)}
          onToggleSave={() => {
            holdFeed();
            const nextSaved = !post.saved;
            replace({ ...post, saved: nextSaved });
            void saveFeedPost(post.id).then((result) => replace(result.post)).catch(() => {
              replace({ ...post, saved: !nextSaved });
              toast.error('Não foi possível salvar a publicação.');
            });
          }}
          onShare={() => setSharePost(post)}
          onToggleComments={() => {
            const open = openCard !== cardKey;
            setOpenCard(open ? cardKey : null);
            if (open) window.setTimeout(() => document.getElementById(`comentario-${cardKey}`)?.focus(), 0);
          }}
          onAddComment={(replyTo, draft) => {
            const text = (draft?.body ?? '').trim();
            const media = draft?.media ?? [];
            if (media.some((item) => item.url.startsWith('blob:'))) {
              toast.error('Espere o arquivo terminar de enviar.');
              return false;
            }
            if (!text && media.length === 0) return false;
            if (text.length > 2000) {
              toast.error('O comentário pode ter até 2000 caracteres.');
              return false;
            }
            holdFeed();
            return commentFeedPost(post.id, text, media, replyTo, draft?.blocks).then((result) => {
              replace({ ...result.post, commentsOpen: true });
            }).catch((error) => {
              const code = error instanceof Error ? error.message : '';
              toast.error(code === 'body' || code === 'length' ? 'O comentário pode ter até 2000 caracteres.' : 'Não foi possível comentar.');
              return false;
            });
          }}
          onFile={(file) => stageCommentFile(post.id, file)}
          onGifFile={(file) => stageCommentFile(post.id, file, 'gif')}
          onAudioFile={(file) => stageCommentFile(post.id, file, 'audio')}
          onPasteFile={(file) => stageCommentFile(post.id, file)}
          onSlot={(slot) => {
            slots.current[post.id] = slot;
            if (!slot) return;
            const queued = waiting.current[post.id] ?? [];
            waiting.current[post.id] = [];
            queued.forEach((item) => slot.add(item));
          }}
          onLikeComment={(commentId) => {
            const optimistic = {
              ...post,
              commentsOpen: true,
              comments: post.comments.map((comment) => comment.id === commentId ? { ...comment, liked: !comment.liked, likes: Math.max(0, comment.likes + (comment.liked ? -1 : 1)) } : comment),
            };
            likeHold.current.set(post.id, optimistic);
            holdFeed();
            replace(optimistic);
            void likeFeedComment(post.id, commentId).then((result) => {
              likeHold.current.set(post.id, { ...result.post, commentsOpen: true });
              replace({ ...result.post, commentsOpen: true });
            }).catch(() => {
              likeHold.current.delete(post.id);
              replace({ ...post, commentsOpen: true });
              toast.error('Não foi possível curtir o comentário.');
            });
          }}
          onVote={(optionId) => {
            const optimistic = previewVote(post, optionId);
            voteHold.current.set(post.id, optimistic);
            holdFeed();
            replace(optimistic);
            return voteFeedPost(post.id, optionId).then((result) => {
              voteHold.current.set(post.id, result.post);
              replace(result.post);
            }).catch(() => {
              voteHold.current.delete(post.id);
              replace(post);
              toast.error('Não foi possível registrar o voto.');
            });
          }}
          onDelete={!repost && canRemove(post) ? () => void removePost(post) : undefined}
          onSaveEdit={mode === 'mural' && !repost && canRemove(post) && post.kind !== 'recognition' ? async (draft) => {
            try {
              const result = await updateFeedPost(post.id, draft);
              holdFeed();
              replace(result.post);
              toast.success('Publicação atualizada.');
            } catch {
              toast.error('Não foi possível salvar. A publicação não foi alterada.');
              throw new Error('edit');
            }
          } : undefined}
          canDeleteComment={(commentId) => canDelete(post, commentId)}
          onDeleteComment={(commentId) => {
            if (!window.confirm('Excluir este comentário?')) return;
            void deleteFeedComment(post.id, commentId).then((result) => replace({ ...result.post, commentsOpen: true })).catch(() => toast.error('Não foi possível excluir o comentário.'));
          }}
        />
      </div>
    );
  }

  return (
    <ExpandProvider>
    <div className="flex w-full flex-col gap-6">
      {mode === 'recognition' ? null : <MuralTop />}

      {mode === 'recognition' ? (canRecognize ? <RecognitionComposer onCreated={() => window.dispatchEvent(new Event('unica-feed-refresh'))} /> : null) : <CreatePost onPublish={publish} journal={journalShare} onClearJournal={() => setParams({}, { replace: true })} />}

      {mode === 'mural' ? (
        <div className="flex justify-end">
          <button type="button" aria-pressed={savedOnly} onClick={() => setSavedOnly((value) => !value)} className={`inline-flex h-11 items-center rounded-2xl px-4 text-base font-semibold ${savedOnly ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/25' : 'bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600'}`}>Salvos</button>
        </div>
      ) : null}

      {mode === 'mural' && feedError && posts.length === 0 ? (
        <p className="unica-surface px-5 py-8 text-center text-[13px] text-muted-foreground">Não foi possível carregar as publicações. Nada foi apagado do mural.</p>
      ) : null}

      {savedOnly && feedCards.length === 0 ? <p className="unica-surface px-5 py-8 text-center text-[13px] text-muted-foreground">Nenhuma publicação salva.</p> : null}
      {!savedOnly && query.trim() && mode === 'mural' && posts.length > 0 && feedCards.length === 0 ? <p className="unica-surface px-5 py-8 text-center text-[13px] text-muted-foreground">Nenhuma publicação encontrada.</p> : null}

      {preview && mode === 'mural' ? <FeedPreview /> : null}

      {mode === 'recognition' && visiblePosts.length === 0 && visibleReposts.length === 0 ? (
        <p className="unica-surface px-5 py-8 text-center text-[13px] text-muted-foreground">Nenhum reconhecimento ainda.</p>
      ) : null}

      {feedCards.map((card) => renderFeedPost(card.post, card.key, card.repost))}
      <SharePostDialog
        post={sharePost}
        onClose={() => setSharePost(null)}
        onShared={(id) => { void shareFeedPost(id).then((result) => replace(result.post)).catch(() => toast.error('Não foi possível registrar o compartilhamento.')); }}
      />
      {commentCrops[0] ? (
        <ImageCrop
          key={commentCrops[0].id}
          file={commentCrops[0].file}
          holdCrop
          onCancel={() => setCommentCrops((current) => current.slice(1))}
          onConfirm={(ready) => {
            const current = commentCrops[0];
            if (!current) return;
            setCommentCrops((list) => list.filter((item) => item.id !== current.id));
            attachCommentFile(current.postId, ready, 'image');
          }}
        />
      ) : null}
      {commentAudios[0] ? (
        <AudioTrim
          key={commentAudios[0].id}
          file={commentAudios[0].file}
          onCancel={() => setCommentAudios((current) => current.slice(1))}
          onConfirm={(ready) => {
            const current = commentAudios[0];
            if (!current) return;
            setCommentAudios((list) => list.filter((item) => item.id !== current.id));
            attachCommentFile(current.postId, ready, 'audio');
          }}
        />
      ) : null}
    </div>
    </ExpandProvider>
  );
};
