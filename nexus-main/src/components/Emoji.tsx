import { cn } from '@/lib/utils';
import { Fragment, type FC, type ReactNode } from 'react';

const EMOJI = /\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?)*/gu;

export const Emoji: FC<{ emoji: string; className?: string }> = ({ emoji, className }) => (
  <span role="img" aria-label={emoji} className={cn('unica-emoji', className)}>{emoji}</span>
);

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
