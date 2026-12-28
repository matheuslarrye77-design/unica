import { type FC } from 'react';
import { WaveAudio } from './WaveAudio';
import { FileText } from 'lucide-react';
import { JournalNewsCard } from './JournalNewsCard';
import { PollPost } from './PollPost';
import { photoSrc } from '@/lib/photoSrc';
import { FeedPhoto, ZoomImage } from './PhotoGallery';
import { ReadMore } from './ReadMore';
import { useJournalArticles } from '@/components/journal/useJournal';
import { articleSummary, parseJournalPieces, resolveJournalAsset, type JournalArticle, type JournalCategory } from '@/data/journal';
import type { SocialPost } from './types';
import { EmojiText } from '@/components/Emoji';
import { shownBesideMedia } from './composerBreak';

function asCategory(value?: string | null): JournalCategory | undefined {
  if (value === 'processos' || value === 'urgente' || value === 'social' || value === 'treinamentos') return value;
  return undefined;
}

function cleanCaption(value: string) {
  return value
    .replace(/legenda da publicação \(opcional\)/gi, '')
    .replace(/\{\{(?:img:lib:[a-z0-9]+|file:(?:video|audio|document):[^}]+)\}\}/g, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}

function captionText(post: SocialPost, title: string, excerpt: string) {
  const labeled = [post.caption, post.comment].filter(Boolean).join('\n').trim();
  if (labeled && labeled !== title && labeled !== excerpt) return labeled;
  let body = (post.body || '').trim();
  if (!body || body === title || body === excerpt) return '';
  if (title && body.startsWith(title)) body = body.slice(title.length).replace(/^\s+/, '');
  if (excerpt && (body === excerpt || body.startsWith(excerpt))) body = body.slice(excerpt.length).replace(/^\s+/, '');
  return body === title || body === excerpt ? '' : body;
}

function fileKeys(url?: string) {
  if (!url) return [];
  const resolved = resolveJournalAsset(url);
  return [...new Set([url, resolved].filter(Boolean))];
}

function articleFileUrls(article?: JournalArticle) {
  const urls = new Set<string>();
  if (!article) return urls;
  const add = (url?: string) => fileKeys(url).forEach((key) => urls.add(key));
  add(article.cover);
  article.media.forEach((item) => add(item.url));
  parseJournalPieces(article.content).forEach((piece) => {
    if (piece.kind === 'image') add(piece.ref);
    if (piece.kind === 'video' || piece.kind === 'audio' || piece.kind === 'document') add(piece.url);
  });
  return urls;
}

export const AnnouncementPost: FC<{ post: SocialPost; expandId?: string; onVote?: (optionId: string) => void }> = ({ post, expandId, onVote }) => {
  const articles = useJournalArticles();
  const href = post.journalHref || '/announcements';
  const article = post.journalHref
    ? articles.find((item) => post.journalHref?.endsWith(`/${item.id}`))
    : undefined;
  const title = post.bannerTitle || article?.title || 'Notícia do jornal';
  const category = asCategory(post.journalCategory) || article?.category;
  const journalPost = Boolean(post.journalHref || article);
  const excerpt = articleSummary(post.journalExcerpt || (article ? article.content : ''));
  const caption = cleanCaption(captionText(post, title, excerpt));
  const files = post.attachments?.length ? post.attachments : post.attachment ? [post.attachment] : [];
  const attached = new Set(files.flatMap((item) => fileKeys(item.url)));
  const newsFiles = articleFileUrls(article);
  const hideNewsFile = (url: string | undefined, kind: 'image' | 'video' | 'audio' | 'document') => {
    if (!journalPost || !url) return false;
    if (fileKeys(url).some((key) => newsFiles.has(key))) return true;
    return !article && (kind === 'video' || kind === 'audio' || kind === 'document') && !fileKeys(url).some((key) => attached.has(key));
  };
  const sequence = (post.blocks ?? []).filter((block) => {
    if (block.type === 'poll') return Boolean(post.poll?.length);
    if (block.type === 'text') return true;
    if (block.type === 'image') return !hideNewsFile(block.url, 'image');
    if (block.type === 'video' || block.type === 'audio' || block.type === 'document') return !hideNewsFile(block.url, block.type);
    return true;
  });
  const ordered = sequence.some((block) => block.type === 'text' || block.type === 'poll' || block.type === 'video' || block.type === 'audio' || block.type === 'document' || (block.type === 'image' && !block.display));
  const inlinePoll = sequence.some((block) => block.type === 'poll');
  const decorative = new Set((post.blocks ?? []).flatMap((block) => (block.type === 'image' && block.display ? [block.url] : [])));
  const listed = post.images?.length ? post.images : post.image ? [post.image] : [];
  const extras = listed.filter((url) => !decorative.has(url) && url !== post.image && !hideNewsFile(url, 'image'));
  const stickers = (post.blocks ?? []).filter((block) => block.type === 'image' && block.display && !hideNewsFile(block.url, 'image'));
  const audios = files.filter((item) => item.type === 'audio' && !hideNewsFile(item.url, 'audio'));
  const docs = files.filter((item) => item.type !== 'audio' && !hideNewsFile(item.url, item.type));

  if (ordered) {
    return (
      <div className="mt-3">
        {sequence.map((block, index) => {
          if (block.type === 'text') {
            const previous = sequence[index - 1];
            const next = sequence[index + 1];
            const shown = shownBesideMedia(block.text, Boolean(next && next.type !== 'text'), Boolean(previous && previous.type !== 'text'));
            if (!shown.trim()) {
              const blanks = shown.match(/\n/g)?.length ?? 0;
              if (!block.text.includes('\n')) return null;
              return <span key={`quebra-${index}`} className="block w-full" style={{ height: blanks * 22 }} />;
            }
            return <p key={`texto-${index}`} className="mb-3 whitespace-pre-wrap text-[15px] leading-6 text-[#3C3148]"><EmojiText text={shown} /></p>;
          }
          if (block.type === 'image' && block.display) {
            return (
              <span key={`${block.url}-${index}`} className="mb-3 inline-grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#F5F1FF]">
                <ZoomImage src={block.url} alt={block.display === 'gif' ? 'GIF' : 'Figurinha'} className="h-24 w-24 object-contain" />
              </span>
            );
          }
          if (block.type === 'image') return <FeedPhoto key={`${block.url}-${index}`} src={block.url} className="mb-3 rounded-xl" />;
          if (block.type === 'video') return <video key={`${block.url}-${index}`} src={photoSrc(block.url)} controls preload="metadata" playsInline className="mb-3 block h-auto max-h-[420px] w-full rounded-xl bg-black object-contain" />;
          if (block.type === 'audio') return <div key={`${block.url}-${index}`} className="mb-3"><WaveAudio url={block.url} start={block.start} duration={block.duration} /></div>;
          if (block.type === 'document') return <a key={`${block.url}-${index}`} href={block.url} download={block.name} className="mb-3 inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm"><FileText className="h-4 w-4 text-primary" />{block.name}</a>;
          if (block.type === 'poll' && post.poll && post.poll.length > 0 && onVote) return <div key={`enquete-${index}`} className="mb-3"><PollPost post={post} onVote={onVote} optionsOnly expandId={`${post.id}-enquete`} /></div>;
          return null;
        })}
        {!inlinePoll && post.poll && post.poll.length > 0 && onVote ? <div className="mb-3"><PollPost post={post} onVote={onVote} optionsOnly expandId={`${post.id}-enquete`} /></div> : null}
        <JournalNewsCard title={title} category={category} excerpt={excerpt} href={href} />
      </div>
    );
  }

  return (
    <div className="mt-3">
      {caption ? (
        <div className="mb-3">
          <ReadMore id={expandId ?? `${post.id}-legenda`} text={caption} className="text-[15px] leading-6 text-[#3C3148]" />
        </div>
      ) : null}
      {audios.map((item, index) => item.url ? <div key={`audio-${index}`} className="mb-3"><WaveAudio url={item.url} start={item.start} duration={item.duration} /></div> : null)}
      {stickers.length ? (
        <div className="mb-3 flex w-full flex-wrap items-end gap-2">
          {stickers.map((block, index) => block.type === 'image' ? (
            <span key={`${block.url}-${index}`} className="inline-grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#F5F1FF]">
              <ZoomImage src={block.url} alt={block.display === 'gif' ? 'GIF' : 'Figurinha'} className="h-24 w-24 object-contain" />
            </span>
          ) : null)}
        </div>
      ) : null}
      {extras.length ? (
        <div className={`mb-3 grid gap-2 ${extras.length > 1 ? 'grid-cols-2' : ''}`}>
          {extras.map((url) => <FeedPhoto key={url} src={url} className="rounded-xl" />)}
        </div>
      ) : null}
      {docs.map((item, index) => (
        <div key={`${item.url ?? item.name}-${index}`} className="mb-3">
          {item.type === 'video' && item.url ? <video src={photoSrc(item.url)} controls preload="metadata" playsInline className="block h-auto max-h-[420px] w-full rounded-xl bg-black object-contain" /> : null}
          {item.type === 'document' && item.url ? <a href={item.url} download={item.name} className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm"><FileText className="h-4 w-4 text-primary" />{item.name}</a> : null}
        </div>
      ))}
      {post.poll && post.poll.length > 0 && onVote ? <div className="mb-3"><PollPost post={post} onVote={onVote} optionsOnly={caption === (post.body || '').trim()} expandId={`${post.id}-enquete`} /></div> : null}
      <JournalNewsCard title={title} category={category} excerpt={excerpt} href={href} />
    </div>
  );
};
