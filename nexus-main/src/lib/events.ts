import { authHeaders } from '@/lib/session';
import { useEffect, useState } from 'react';

export type AgendaType = 'reuniao' | 'evento' | 'aniversario' | 'ferias' | 'folga' | 'outro';

export type AgendaEvent = {
  id: string;
  title: string;
  type: AgendaType;
  date: string;
  startTime: string;
  endTime: string;
  place: string;
  description: string;
  participantIds: string[];
  everyone: boolean;
  personId: string;
  personName: string;
  avatar: string;
  ownerId?: string;
};

export type AgendaDraft = Partial<AgendaEvent> & { title: string; type: AgendaType; date: string };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, credentials: 'include', headers: { ...authHeaders(), ...init?.headers } });
  if (!response.ok) throw new Error(String(response.status));
  return response.json() as Promise<T>;
}

export async function loadEvents() {
  const result = await request<{ events: AgendaEvent[]; deletedIds?: string[] }>('/api/events');
  const remoteDeleted = result.deletedIds ?? [];
  const missing = readDeletedEvents().filter((id) => !remoteDeleted.includes(id));
  for (const id of missing) {
    await request<{ ok: boolean }>(`/api/events/${id}`, { method: 'DELETE' }).catch(() => undefined);
  }
  if (!missing.length) return result;
  return request<{ events: AgendaEvent[]; deletedIds?: string[] }>('/api/events');
}

export function readDeletedEvents() {
  try {
    const parsed = JSON.parse(localStorage.getItem('unica-events-deleted') ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function createEvent(draft: AgendaDraft) {
  return request<{ event: AgendaEvent }>('/api/events', { method: 'POST', body: JSON.stringify(draft) });
}

export function updateEvent(id: string, draft: AgendaDraft) {
  return request<{ event: AgendaEvent }>(`/api/events/${id}`, { method: 'PUT', body: JSON.stringify(draft) });
}

export function deleteEvent(id: string) {
  return request<{ ok: boolean }>(`/api/events/${id}`, { method: 'DELETE' });
}

export function notifyEvents() {
  window.dispatchEvent(new Event('unica-events'));
}

export function useAgendaEvents() {
  const [events, setEvents] = useState<AgendaEvent[]>([]);
  useEffect(() => {
    const refresh = () => {
      void loadEvents().then((result) => {
        const deleted = [...new Set([...readDeletedEvents(), ...(result.deletedIds ?? [])])];
        localStorage.setItem('unica-events-deleted', JSON.stringify(deleted));
        setEvents(result.events.filter((event) => !deleted.includes(event.id)));
      }).catch(() => setEvents([]));
    };
    refresh();
    const timer = window.setInterval(refresh, 8000);
    window.addEventListener('unica-events', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('unica-events', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  return events;
}

export function parseAgendaDate(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

export function agendaParts(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!match) return { year: 1970, month: 0, day: 1 };
  return { year: Number(match[1]), month: Math.min(11, Math.max(0, Number(match[2]) - 1)), day: Math.min(31, Math.max(1, Number(match[3]))) };
}

export function birthdayAnchor(month: number, day: number) {
  const last = new Date(2000, month + 1, 0).getDate();
  return new Date(2000, month, Math.min(day, last));
}

export function birthdayDate(year: number, month: number, day: number) {
  const last = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(day, last));
}

export function nextOccurrence(event: AgendaEvent, from = new Date()) {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  if (event.type !== 'aniversario') return parseAgendaDate(event.date);
  const birth = parseAgendaDate(event.date);
  const thisYear = birthdayDate(start.getFullYear(), birth.getMonth(), birth.getDate());
  return thisYear >= start ? thisYear : birthdayDate(start.getFullYear() + 1, birth.getMonth(), birth.getDate());
}
