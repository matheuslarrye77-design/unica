import { PostCard } from '@/components/social/PostCard';
import { SharePostDialog } from '@/components/social/SharePostDialog';
import { previewVote } from '@/lib/pollVote';
import { PageFrame } from '@/components/shell/PageFrame';
import { commentFeedPost, likeFeedComment, likeFeedPost, loadFeed, saveFeedPost, shareFeedPost, voteFeedPost } from '@/lib/feed';
import { useInstitution } from '@/lib/institution';
import type { SocialPost } from '@/components/social/types';
import { type FC, useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

export const PostPage: FC = () => {
  const { id } = useParams();
  const { ready, muralAvailable } = useInstitution();
  const [post, setPost] = useState<SocialPost | null>(null);
  const [missing, setMissing] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  useEffect(() => {
    void loadFeed().then((feed) => {
      const found = feed.posts.find((item) => item.id === id) ?? null;
      setPost(found ? { ...found, commentsOpen: true } : null);
      setMissing(!found);
    }).catch(() => setMissing(true));
  }, [id]);

  if (ready && !muralAvailable) return <Navigate to="/announcements" replace />;

  function show(next: SocialPost) {
    setPost({ ...next, commentsOpen: true });
  }

  return (
    <PageFrame>
      <Link to="/" className="mb-4 inline-flex text-sm font-medium text-primary">Voltar ao mural</Link>
      {missing ? <p className="text-sm text-muted-foreground">Esta publicação não está disponível.</p> : null}
      {post ? (
        <PostCard
          post={{ ...post, commentsOpen: true }}
          onLike={() => {
            const previous = post;
            void likeFeedPost(previous.id, 'like').then((result) => show(result.post)).catch(() => {
              setPost(previous);
              toast.error('Não foi possível registrar a reação.');
            });
          }}
          onReact={(kind) => {
            const previous = post;
            void likeFeedPost(previous.id, kind).then((result) => show(result.post)).catch(() => {
              setPost(previous);
              toast.error('Não foi possível registrar a reação.');
            });
          }}
          onToggleSave={() => {
            const previous = post;
            void saveFeedPost(previous.id).then((result) => show(result.post)).catch(() => {
              setPost(previous);
              toast.error('Não foi possível salvar a publicação.');
            });
          }}
          onShare={() => setShareOpen(true)}
          onToggleComments={() => undefined}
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
            return commentFeedPost(post.id, text, media, replyTo, draft?.blocks).then((result) => {
              show(result.post);
            }).catch((error) => {
              const code = error instanceof Error ? error.message : '';
              toast.error(code === 'body' || code === 'length' ? 'O comentário pode ter até 2000 caracteres.' : 'Não foi possível comentar.');
              return false;
            });
          }}
          onLikeComment={(commentId) => {
            const previous = post;
            void likeFeedComment(previous.id, commentId).then((result) => show(result.post)).catch(() => {
              setPost(previous);
              toast.error('Não foi possível curtir o comentário.');
            });
          }}
          onVote={(optionId) => {
            const previous = post;
            const optimistic = previewVote(previous, optionId);
            setPost({ ...optimistic, commentsOpen: true });
            return voteFeedPost(previous.id, optionId).then((result) => show(result.post)).catch(() => {
              setPost(previous);
              toast.error('Não foi possível registrar o voto.');
            });
          }}
        />
      ) : null}
      <SharePostDialog
        post={shareOpen ? post : null}
        onClose={() => setShareOpen(false)}
        onShared={(sharedId) => {
          void shareFeedPost(sharedId).then((result) => show(result.post)).catch(() => toast.error('Não foi possível registrar o compartilhamento.'));
        }}
      />
    </PageFrame>
  );
};
