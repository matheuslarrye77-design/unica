import { LOGIN_REQUIRED } from '@/lib/loginGate';
import { authHeaders, getDemoId } from '@/lib/session';

export type NoticeKind = 'com' | 'men' | 'sug' | 'rea';

export type NoticeItem = {
  id: string;
  userId: string;
  pref: string;
  kind: NoticeKind;
  actorId: string;
  actorName: string;
  actorAvatar: string;
  action: string;
  preview: string;
  media: '' | 'foto' | 'video';
  href: string;
  targetId: string;
  createdAt: string;
  read: boolean;
};

export type NoticePayload = { items: NoticeItem[]; unread: number };

function headers() {
  return { ...authHeaders(), ...(LOGIN_REQUIRED ? {} : { 'x-unica-demo': getDemoId() }) };
}

export async function loadNotifications(): Promise<NoticePayload> {
  const response = await fetch('/api/notifications', { credentials: 'include', headers: headers() });
  if (!response.ok) throw new Error('notifications');
  return response.json() as Promise<NoticePayload>;
}

export async function readNotifications(ids?: string[], all = false): Promise<NoticePayload> {
  const response = await fetch('/api/notifications/read', {
    method: 'POST',
    credentials: 'include',
    headers: headers(),
    body: JSON.stringify(all ? { all: true } : { ids: ids ?? [] }),
  });
  if (!response.ok) throw new Error('notifications');
  return response.json() as Promise<NoticePayload>;
}

export function noticeWhen(iso: string) {
  const delta = Date.now() - Date.parse(iso);
  if (!Number.isFinite(delta) || delta < 45_000) return 'agora';
  const minutes = Math.round(delta / 60_000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h`;
  return `${Math.round(hours / 24)} d`;
}
