import { teamRoster } from '@/data/team';
import { mergeTeamRoster, type DirectoryPerson, type RosterPayload } from '@/lib/teamDirectory';
import { authHeaders, setRosterAvatarLookup } from '@/lib/session';
import { useEffect, useState } from 'react';

const CACHE_KEY = 'unica-team-directory';

let live: DirectoryPerson[] | null = null;
let ticket = 0;
let inflight: Promise<void> | null = null;
let queued = false;
const listeners = new Set<(people: DirectoryPerson[]) => void>();

function readCache(): DirectoryPerson[] | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as DirectoryPerson[] | null;
    return Array.isArray(parsed) ? parsed.filter((person) => person && typeof person.id === 'string' && typeof person.name === 'string') : null;
  } catch {
    return null;
  }
}

export function currentTeam() {
  return live ?? readCache() ?? teamRoster;
}

export function rememberTeam(people: DirectoryPerson[]) {
  publish(people);
  return people;
}

setRosterAvatarLookup((authorId, author) => {
  const person = currentTeam().find((item) => (authorId && item.id === authorId) || (author && item.name === author));
  return person?.avatar ?? '';
});

function publish(people: DirectoryPerson[]) {
  live = people;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(people));
  } catch {
    /* o mural continua com a equipe já carregada */
  }
  listeners.forEach((listener) => listener(people));
}

export async function refreshTeam() {
  if (inflight) {
    queued = true;
    return inflight;
  }
  inflight = (async () => {
    do {
      queued = false;
      const mine = ++ticket;
      try {
        const response = await fetch('/api/colleagues', { credentials: 'include', headers: authHeaders() });
        if (!response.ok || mine !== ticket) continue;
        publish(mergeTeamRoster(await response.json() as RosterPayload));
      } catch {
        /* mantém a equipe já carregada */
      }
    } while (queued);
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

export function useTeamDirectory() {
  const [people, setPeople] = useState<DirectoryPerson[]>(currentTeam);
  useEffect(() => {
    listeners.add(setPeople);
    void refreshTeam();
    const onFocus = () => void refreshTeam();
    window.addEventListener('focus', onFocus);
    return () => {
      listeners.delete(setPeople);
      window.removeEventListener('focus', onFocus);
    };
  }, []);
  return people;
}
