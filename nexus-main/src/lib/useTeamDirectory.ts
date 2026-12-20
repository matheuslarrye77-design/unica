import { teamRoster } from '@/data/team';
import { mergeTeamRoster, type DirectoryPerson, type RosterPayload } from '@/lib/teamDirectory';
import { authHeaders } from '@/lib/session';
import { useEffect, useState } from 'react';

let live: DirectoryPerson[] | null = null;
let ticket = 0;
let inflight: Promise<void> | null = null;
let queued = false;
const listeners = new Set<(people: DirectoryPerson[]) => void>();

export function currentTeam() {
  return live ?? teamRoster;
}

function publish(people: DirectoryPerson[]) {
  live = people;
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
