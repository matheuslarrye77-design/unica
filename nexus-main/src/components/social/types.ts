export type Attachment = {
  type: 'video' | 'document' | 'audio';
  name: string;
  url?: string;
  start?: number;
  duration?: number;
};

export type CommentMedia = { kind: 'gif' | 'sticker' | 'image' | 'video' | 'audio' | 'document'; url: string; name?: string };

export type CommentBlock =
  | { type: 'text'; text: string }
  | { type: CommentMedia['kind']; url: string; name?: string };

export type CommentDraft = {
  body: string;
  media: CommentMedia[];
  blocks: CommentBlock[];
};

export function commentMediaList(media?: CommentMedia | CommentMedia[]): CommentMedia[] {
  if (!media) return [];
  return Array.isArray(media) ? media : [media];
}

export type PostBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; url: string; display?: 'sticker' | 'gif'; frame?: 'sm' | 'md' | 'lg' }
  | { type: 'video' | 'audio' | 'document'; url: string; name: string; start?: number; duration?: number }
  | { type: 'poll' };

export type SocialComment = {
  id: string;
  author: string;
  authorId?: string;
  avatar: string;
  body: string;
  time: string;
  likes: number;
  liked: boolean;
  blocks?: CommentBlock[];
  media?: CommentMedia | CommentMedia[];
  replyTo?: string;
  createdAt?: string;
};

export type PollOption = {
  id: string;
  label: string;
  votes: number;
};

export type PostKind = 'text' | 'image' | 'announcement' | 'recognition' | 'leadership' | 'poll' | 'event';

export type SocialPost = {
  id: string;
  kind: PostKind;
  author: string;
  authorId?: string;
  role: string;
  department: string;
  avatar: string;
  time: string;
  body: string;
  image?: string;
  images?: string[];
  blocks?: PostBlock[];
  attachment?: Attachment;
  attachments?: Attachment[];
  likes: number;
  liked: boolean;
  reaction?: 'like' | 'love' | null;
  myReactions?: ('like' | 'love')[];
  reactors?: { name: string; kind: 'like' | 'love'; userId?: string }[];
  saved?: boolean;
  shares: number;
  shared: boolean;
  comments: SocialComment[];
  commentsOpen: boolean;
  bannerTitle?: string;
  journalHref?: string;
  journalCategory?: string;
  journalExcerpt?: string;
  recognizedName?: string;
  recognizedId?: string;
  recognizedBy?: string;
  receivedRecognition?: boolean;
  caption?: string;
  comment?: string;
  tag?: string;
  poll?: PollOption[];
  pollMultiple?: boolean;
  pollShowVoters?: boolean;
  pollVoters?: { optionId: string; name: string; avatar?: string; userId?: string }[];
  pollClosesAt?: string;
  pollClosed?: boolean;
  votedId?: string | null;
  votedIds?: string[];
  eventWhen?: string;
  eventWhere?: string;
  audience?: 'team' | 'management';
  mood?: string;
  moodAudience?: 'team' | 'management' | 'self';
  shareMood?: boolean;
  createdAt?: string;
};
