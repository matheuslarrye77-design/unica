import type { SocialPost } from '@/components/social/types';

export function previewVote(post: SocialPost, optionId: string): SocialPost {
  if (post.pollClosed || !post.poll?.some((option) => option.id === optionId)) return post;
  const poll = post.poll.map((option) => ({ ...option }));
  const current = new Set(post.votedIds?.length ? post.votedIds : post.votedId ? [post.votedId] : []);
  const chosen = poll.find((option) => option.id === optionId);
  if (!chosen) return post;
  if (post.pollMultiple) {
    if (current.has(optionId)) {
      current.delete(optionId);
      chosen.votes = Math.max(0, chosen.votes - 1);
    } else {
      current.add(optionId);
      chosen.votes += 1;
    }
  } else if (current.has(optionId)) {
    current.delete(optionId);
    chosen.votes = Math.max(0, chosen.votes - 1);
  } else {
    for (const option of poll) {
      if (current.has(option.id)) option.votes = Math.max(0, option.votes - 1);
    }
    current.clear();
    current.add(optionId);
    chosen.votes += 1;
  }
  const votedIds = [...current];
  return { ...post, poll, votedIds, votedId: votedIds[0] ?? null };
}

export function sameVote(left: SocialPost, right: SocialPost) {
  const ids = (post: SocialPost) => [...(post.votedIds?.length ? post.votedIds : post.votedId ? [post.votedId] : [])].sort().join('|');
  return ids(left) === ids(right);
}
