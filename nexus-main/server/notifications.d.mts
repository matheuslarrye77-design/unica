export type NoticePerson = { id: string; name: string; avatar?: string };
export type NoticeActor = { id: string; name: string; avatar?: string };
export type NoticeRecord = {
  id: string;
  userId: string;
  href?: string;
  targetId?: string;
  read?: boolean;
};

export function wantsNotice(dir: string, userId: string, pref: string): Promise<boolean>;
export function mentionedPeople(text: string, people: NoticePerson[], actorId: string): NoticePerson[];
export function listNotifications(dir: string, userId: string): Promise<{ items: NoticeRecord[]; unread: number }>;
export function markNotifications(dir: string, userId: string, ids: string[], all?: boolean): Promise<{ items: NoticeRecord[]; unread: number }>;
export function dropNotifications(dir: string, match: (item: NoticeRecord) => boolean): Promise<void>;
export function notifyComment(dir: string, notice: Record<string, unknown>): Promise<void>;
export function notifyMention(dir: string, notice: Record<string, unknown>): Promise<void>;
export function notifySuggestion(dir: string, notice: Record<string, unknown>): Promise<void>;
export function queueReaction(dir: string, notice: Record<string, unknown>): Promise<void>;
export function notifyMentionsInText(dir: string, notice: { text?: string; people: NoticePerson[]; actor: NoticeActor; href: string; targetId: string; preview?: string; media?: unknown }): Promise<void>;
export function commentPreview(text: unknown, media: unknown): { preview: string; media: string };
export function findPersonByName(people: NoticePerson[], name: string): NoticePerson | null;
