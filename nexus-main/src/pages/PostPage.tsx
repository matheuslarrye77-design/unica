import { PostCard } from '@/components/social/PostCard';
import { previewVote } from '@/components/social/PollPost';
import { PageFrame } from '@/components/shell/PageFrame';
import { loadFeed, voteFeedPost } from '@/lib/feed';
import type { SocialPost } from '@/components/social/types';
import { type FC, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';

export const PostPage: FC = () => {
  const { id } = useParams();
  const [post, setPost] = useState<SocialPost | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    void loadFeed().then((feed) => {
      const found = feed.posts.find((item) => item.id === id) ?? null;
      setPost(found);
      setMissing(!found);
    }).catch(() => setMissing(true));
  }, [id]);

  return (
    <PageFrame>
      <Link to="/" className="mb-4 inline-flex text-sm font-medium text-primary">Voltar ao mural</Link>
      {missing ? <p className="text-sm text-muted-foreground">Esta publicação não está disponível.</p> : null}
      {post ? (
        <PostCard
          post={{ ...post, commentsOpen: true }}
          onLike={() => undefined}
          onShare={() => undefined}
          onToggleComments={() => undefined}
          onAddComment={() => undefined}
          onLikeComment={() => undefined}
          onVote={(optionId) => {
            if (!post) return;
            const previous = post;
            const optimistic = previewVote(previous, optionId);
            setPost(optimistic);
            return voteFeedPost(previous.id, optionId).then((result) => setPost({ ...result.post, commentsOpen: true })).catch(() => {
              setPost(previous);
              toast.error('Não foi possível registrar o voto.');
            });
          }}
        />
      ) : null}
    </PageFrame>
  );
};
