import { EmojiText } from '@/components/Emoji';
import { type FC, type ReactNode } from 'react';
import { WaveAudio } from './WaveAudio';
import { FileText } from 'lucide-react';
import { photoSrc } from '@/lib/photoSrc';
import { FeedPhoto, ZoomImage } from './PhotoGallery';
import { PollPost } from './PollPost';
import { ReadMore } from './ReadMore';
import { RecognitionArtCard } from './RecognitionArtCard';
import { personAvatar } from '@/lib/personAvatar';
import { useLivePhoto } from '@/lib/session';
import { useTeamDirectory } from '@/lib/useTeamDirectory';
import { firstNameOf, recognitionHeadline, recognitionLine } from '@/lib/recognitionText';
import type { SocialPost } from './types';
import { shownBesideMedia } from './composerBreak';

function groupedRecognition(sequence: SocialPost['blocks'], post: SocialPost, onVote?: (optionId: string) => void) {
  const rows: ReactNode[] = [];
  const blocks = sequence ?? [];
  let pack: typeof blocks = [];
  const flush = () => {
    if (!pack.length) return;
    const items = pack;
    pack = [];
    rows.push(
      <div key={`figuras-${rows.length}`} className="mt-3 flex w-full flex-wrap gap-2">
        {items.map((block, index) => block.type === 'image' ? (
          <span key={`${block.url}-${index}`} className="inline-grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#F5F1FF]">
            <ZoomImage src={block.url} alt={block.display === 'gif' ? 'GIF' : 'Figurinha'} className="h-24 w-24 object-contain" />
          </span>
        ) : null)}
      </div>,
    );
  };
  blocks.forEach((block, index) => {
    if (block.type === 'image' && block.display) {
      pack.push(block);
      return;
    }
    if (block.type === 'text') {
      const previous = blocks[index - 1];
      const next = blocks[index + 1];
      const shown = shownBesideMedia(block.text, Boolean(next && next.type !== 'text'), Boolean(previous && previous.type !== 'text'));
      if (!shown.trim()) {
        const blanks = Math.max(shown.match(/\n/g)?.length ?? 0, block.text.includes('\n') ? 1 : 0);
        if (!blanks) return;
        flush();
        rows.push(<div key={`quebra-${index}`} style={{ height: blanks * 22 }} />);
        return;
      }
      flush();
      rows.push(<p key={`texto-${index}`} className="mt-2 whitespace-pre-wrap text-[15px] leading-6 text-[#514663]"><EmojiText text={shown} /></p>);
      return;
    }
    flush();
    if (block.type === 'image') rows.push(<FeedPhoto key={`${block.url}-${index}`} src={block.url} className="mt-3 rounded-2xl" />);
    if (block.type === 'video') rows.push(<video key={`${block.url}-${index}`} src={photoSrc(block.url)} controls preload="metadata" playsInline className="mt-3 block h-auto max-h-[420px] w-full rounded-xl bg-black object-contain" />);
    if (block.type === 'audio') rows.push(<div key={`${block.url}-${index}`} className="mt-3"><WaveAudio url={block.url} start={block.start} duration={block.duration} /></div>);
    if (block.type === 'document') rows.push(<a key={`${block.url}-${index}`} href={block.url} download={block.name} className="mt-3 inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm"><FileText className="h-4 w-4 text-primary" />{block.name}</a>);
    if (block.type === 'poll' && post.poll && post.poll.length > 0 && onVote) rows.push(<div key={`enquete-${index}`} className="mt-2"><PollPost post={post} onVote={onVote} optionsOnly expandId={`${post.id}-enquete`} /></div>);
  });
  flush();
  return rows;
}

export const RecognitionPost: FC<{ post: SocialPost; expandId?: string; onVote?: (optionId: string) => void }> = ({ post, expandId, onVote }) => {
  useLivePhoto();
  useTeamDirectory();
  const name = post.recognizedName?.trim() || '';
  const from = (post.recognizedBy?.trim() || post.author).trim();
  const line = name ? (post.receivedRecognition ? recognitionHeadline(from, name, true) : recognitionLine(from, name)) : '';
  const rawCaption = [post.caption, post.comment].filter(Boolean).join('\n').trim()
    || (post.body && post.body !== post.bannerTitle && !post.body.includes('reconheceu o excelente trabalho') ? post.body.trim() : '');
  const caption = rawCaption.replace(/legenda da publicação \(opcional\)/gi, '').trim();
  const sameAsTitle = caption === line || caption === `${firstNameOf(from)} reconheceu o excelente trabalho de ${firstNameOf(name)}!`;
  const sequence = (post.blocks ?? []).filter((block) => block.type !== 'poll' || Boolean(post.poll?.length));
  const ordered = sequence.some((block) => block.type === 'text' || block.type === 'poll' || block.type === 'video' || block.type === 'audio' || block.type === 'document' || (block.type === 'image' && !block.display));
  const inlinePoll = sequence.some((block) => block.type === 'poll');
  const decorative = new Set((post.blocks ?? []).flatMap((block) => (block.type === 'image' && block.display ? [block.url] : [])));
  const listed = post.images?.length ? post.images : post.image ? [post.image] : [];
  const photos = listed.filter((url) => !decorative.has(url));
  const stickers = (post.blocks ?? []).filter((block) => block.type === 'image' && block.display);
  const files = post.attachments?.length ? post.attachments : post.attachment ? [post.attachment] : [];
  const audios = files.filter((item) => item.type === 'audio');
  const docs = files.filter((item) => item.type !== 'audio');
  const hasBlockText = sequence.some((block) => block.type === 'text' && block.text.trim());
  if (ordered) {
    return (
      <div className="mt-3.5">
        {line ? (
          <p className="unica-display text-[20px] leading-7 text-[#29213A]">
            {post.receivedRecognition ? line : <>{firstNameOf(from)} reconheceu <span className="text-[#3C3952]">{name}</span></>}
          </p>
        ) : null}
        {caption && !sameAsTitle && !hasBlockText ? (
          <div className="mt-2">
            <ReadMore id={expandId ?? `${post.id}-reconhecimento`} text={caption} className="text-[15px] leading-6 text-[#514663]" />
          </div>
        ) : null}
        {groupedRecognition(sequence, post, onVote)}
        {!inlinePoll && post.poll && post.poll.length > 0 && onVote ? <div className="mt-2"><PollPost post={post} onVote={onVote} optionsOnly expandId={`${post.id}-enquete`} /></div> : null}
        {name ? <div className="mt-3.5"><RecognitionArtCard name={name} avatar={personAvatar(name)} /></div> : null}
      </div>
    );
  }

  return (
    <div className="mt-3.5">
      {line ? (
        <p className="unica-display text-[20px] leading-7 text-[#29213A]">
          {post.receivedRecognition ? line : <>{firstNameOf(from)} reconheceu <span className="text-[#3C3952]">{name}</span></>}
        </p>
      ) : null}
      {caption && !sameAsTitle ? (
        <div className="mt-2">
          <ReadMore id={expandId ?? `${post.id}-reconhecimento`} text={caption} className="text-[15px] leading-6 text-[#514663]" />
        </div>
      ) : null}
      {audios.map((item, index) => item.url ? <div key={`audio-${index}`} className="mt-3"><WaveAudio url={item.url} start={item.start} duration={item.duration} /></div> : null)}
      {stickers.length ? (
        <div className="mt-3 flex w-full flex-wrap gap-2">
          {stickers.map((block, index) => block.type === 'image' ? (
            <span key={`${block.url}-${index}`} className="inline-grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#F5F1FF]">
              <ZoomImage src={block.url} alt={block.display === 'gif' ? 'GIF' : 'Figurinha'} className="h-24 w-24 object-contain" />
            </span>
          ) : null)}
        </div>
      ) : null}
      {photos.length ? (
        <div className={`mt-3 grid gap-2 ${photos.length > 1 ? 'grid-cols-2' : ''}`}>
          {photos.map((url) => <FeedPhoto key={url} src={url} className="rounded-2xl" />)}
        </div>
      ) : null}
      {docs.map((item, index) => (
        <div key={`${item.url ?? item.name}-${index}`} className="mt-3">
          {item.type === 'video' && item.url ? <video src={photoSrc(item.url)} controls preload="metadata" playsInline className="block h-auto max-h-[420px] w-full rounded-xl bg-black object-contain" /> : null}
          {item.type === 'document' && item.url ? <a href={item.url} download={item.name} className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm"><FileText className="h-4 w-4 text-primary" />{item.name}</a> : null}
        </div>
      ))}
      {post.poll && post.poll.length > 0 && onVote ? <div className="mt-2"><PollPost post={post} onVote={onVote} optionsOnly expandId={`${post.id}-enquete`} /></div> : null}
      {name ? (
        <div className="mt-3.5">
          <RecognitionArtCard name={name} avatar={personAvatar(name)} />
        </div>
      ) : null}
    </div>
  );
};
