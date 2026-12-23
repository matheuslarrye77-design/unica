import type { IncomingMessage, ServerResponse } from 'node:http';

type BirthdayUser = { id: string; name: string };

export function canPlaceSticker(userId: string, stickers: { authorId: string }[]): boolean;

export function cardSeasonYear(month: number, day: number, now?: Date): number;

export function handleBirthdayCard(
  req: IncomingMessage,
  res: ServerResponse,
  url: string,
  user: BirthdayUser,
  dir: string,
  birthOf?: (personId: string) => { month: number; day: number } | null,
): Promise<void>;
