import { emojiAdvance, syncComposerCaret, watchComposerCaret } from '@/lib/emojiCaret';
import { emojiImageCandidates } from '@/lib/emojiImage';
import { cn } from '@/lib/utils';
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type FC, type ReactNode } from 'react';

const EMOJI = /(?:\p{Regional_Indicator}{2})|(?:[#*0-9]\uFE0F?\u20E3)|(?:\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?\p{Emoji_Modifier}?(?:\u200D(?:\p{Extended_Pictographic}|\p{Emoji_Component})(?:\uFE0F|\uFE0E)?\p{Emoji_Modifier}?)*)/gu;

function useEmojiSrc(emoji: string) {
  const urls = emojiImageCandidates(emoji);
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setIndex(0);
    setFailed(false);
  }, [emoji]);
  return {
    src: urls[Math.min(index, Math.max(urls.length - 1, 0))] ?? '',
    failed,
    onError: () => {
      if (index + 1 < urls.length) setIndex(index + 1);
      else setFailed(true);
    },
  };
}

export { emojiImage } from '@/lib/emojiImage';

export const Emoji: FC<{ emoji: string; className?: string }> = ({ emoji, className }) => {
  const image = useEmojiSrc(emoji);
  if (image.failed) return <span role="img" aria-label={emoji} className={cn('unica-emoji', className)}>{emoji}</span>;
  return <img src={image.src} alt={emoji} draggable={false} className={cn('unica-emoji h-[1.15em] w-[1.15em]', className)} onError={image.onError} />;
};

export function EmojiText({ text, className }: { text: string; className?: string }) {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const match of text.matchAll(EMOJI)) {
    const index = match.index ?? 0;
    if (index > cursor) nodes.push(text.slice(cursor, index));
    nodes.push(<Emoji key={`${index}-${match[0]}`} emoji={match[0]} className={className} />);
    cursor = index + match[0].length;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes.map((node, index) => <Fragment key={index}>{node}</Fragment>);
}

function fieldFont(node: HTMLElement | null) {
  const field = node?.closest('[data-text-field]')?.querySelector('textarea');
  if (!(field instanceof HTMLTextAreaElement)) return '';
  const style = getComputedStyle(field);
  return `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
}

const ComposerEmoji: FC<{ emoji: string; className?: string }> = ({ emoji, className }) => {
  const ref = useRef<HTMLImageElement>(null);
  const image = useEmojiSrc(emoji);
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    watchComposerCaret();
    const font = fieldFont(ref.current);
    if (!font) return;
    const size = emojiAdvance('😀', font) || emojiAdvance(emoji, font);
    if (size > 0) setBox({ width: size, height: size });
  }, [emoji]);
  if (image.failed) return <span role="img" aria-label={emoji} className={cn('unica-emoji', className)} style={box ?? undefined}>{emoji}</span>;
  return <img ref={ref} src={image.src} alt={emoji} draggable={false} className={cn('unica-emoji', box ? '' : className)} style={box ?? undefined} onError={image.onError} />;
};

export function ComposerEmojiText({ text, className }: { text: string; className?: string }) {
  useLayoutEffect(() => {
    watchComposerCaret();
    const field = document.activeElement;
    if (field instanceof HTMLTextAreaElement && field.closest('[data-text-field]')) syncComposerCaret(field);
  });
  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const match of text.matchAll(EMOJI)) {
    const index = match.index ?? 0;
    if (index > cursor) nodes.push(text.slice(cursor, index));
    nodes.push(<ComposerEmoji key={`${index}-${match[0]}`} emoji={match[0]} className={className} />);
    cursor = index + match[0].length;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes.map((node, index) => <Fragment key={index}>{node}</Fragment>);
}
