import { currentUser } from '@/data/mockData';
import { profilePhoto, subscribeProfilePhoto } from '@/lib/appearance';
import { LOGIN_REQUIRED } from '@/lib/loginGate';
import { readPasswordToken, rememberPasswordToken } from '@/lib/passwordMemory';
import { useSyncExternalStore } from 'react';

let rosterAvatar: (authorId: string | undefined, author: string) => string = () => '';

export function setRosterAvatarLookup(lookup: (authorId: string | undefined, author: string) => string) {
  rosterAvatar = lookup;
}

export type SessionUser = {
  id: string;
  name: string;
  role: string;
  department: string;
  avatar: string;
  email: string;
};

export type DemoId = 'matheus' | 'helena';

export const DEMO_PROFILES = [
  {
    id: 'matheus' as const,
    name: 'Matheus Larrie',
    role: 'Colaborador',
    department: 'Atendimento',
    avatar: currentUser.avatar,
    email: 'matheus.larrie@unica.local',
    userId: currentUser.id,
    funcao: 'Chat' as const,
  },
  {
    id: 'helena' as const,
    name: 'Helena Duarte',
    role: 'Gerente',
    department: 'Gestão',
    avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=HelenaDuarte',
    email: 'helena.duarte@unica.local',
    userId: 'helena',
  },
];

const DEMO_KEY = 'unica-demo-profile';
let demoId: DemoId = 'matheus';
try {
  const stored = localStorage.getItem(DEMO_KEY);
  if (stored === 'helena' || stored === 'matheus') demoId = stored;
} catch {
  demoId = 'matheus';
}

const demoListeners = new Set<() => void>();

export function getDemoId() {
  return demoId;
}

export function setDemoProfile(id: DemoId) {
  demoId = id;
  try {
    localStorage.setItem(DEMO_KEY, id);
  } catch {
    /* navegador sem armazenamento */
  }
  demoListeners.forEach((listener) => listener());
}

export function useDemoProfile() {
  return useSyncExternalStore(
    (listener) => {
      demoListeners.add(listener);
      return () => demoListeners.delete(listener);
    },
    () => demoId,
    () => 'matheus' as DemoId,
  );
}

const TOKEN = 'unica-session';
const USER = 'unica-user';

export function getSessionUser(): SessionUser | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(USER) ?? 'null') as SessionUser | null;
    return parsed?.id ? parsed : null;
  } catch {
    return null;
  }
}

export function useLivePhoto() {
  return useSyncExternalStore(subscribeProfilePhoto, profilePhoto, () => '');
}

export function shownAvatar(authorId: string | undefined, author: string, stored: string) {
  const me = actor();
  if ((authorId && authorId === me.id) || (author && author === me.name)) return me.avatar || stored;
  const live = rosterAvatar(authorId, author);
  if (live.startsWith('/api/') || live.startsWith('data:image/') || live.includes('/api/photos/')) return live;
  return stored || live;
}

export function actor(): SessionUser {
  const photo = profilePhoto();
  if (!LOGIN_REQUIRED) {
    const profile = DEMO_PROFILES.find((item) => item.id === demoId) ?? DEMO_PROFILES[0];
    return {
      id: profile.userId,
      name: profile.name,
      role: profile.role,
      department: profile.department,
      avatar: photo || profile.avatar,
      email: profile.email,
    };
  }
  const session = getSessionUser();
  if (!session) {
    return { id: '', name: '', role: '', department: '', avatar: photo || '', email: '' };
  }
  return photo ? { ...session, avatar: photo } : session;
}

export function authHeaders() {
  return { 'Content-Type': 'application/json' };
}

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export async function login(email: string, password: string) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, remember: readPasswordToken(email) }),
      });
      const data = await response.json().catch(() => ({})) as { error?: string; user?: SessionUser; remember?: string };
      if (response.ok && data.user) {
        localStorage.setItem(USER, JSON.stringify(data.user));
        localStorage.removeItem(TOKEN);
        if (data.remember) {
          rememberPasswordToken(email, data.remember);
          rememberPasswordToken(data.user.email, data.remember);
        }
        return data.user;
      }
      if (response.status === 401 || data.error === 'invalid') throw new Error('invalid');
      if (response.status === 400) throw new Error('invalid');
    } catch (error) {
      if (error instanceof Error && error.message === 'invalid') throw error;
    }
    await wait(Math.min(500, 200 + attempt * 60));
  }
  throw new Error('unavailable');
}

export async function logout() {
  await fetch('/api/logout', { method: 'POST', credentials: 'include', headers: authHeaders() }).catch(() => undefined);
  localStorage.removeItem(TOKEN);
  localStorage.removeItem(USER);
  try {
    sessionStorage.removeItem('unica-suggestions');
    for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
      const key = sessionStorage.key(index);
      if (key?.startsWith('unica-suggestions:')) sessionStorage.removeItem(key);
    }
  } catch { /* a próxima conta não reaproveita a lista */ }
}

export async function restoreSession() {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      const response = await fetch('/api/session', { credentials: 'include', headers: authHeaders() });
      if (response.status === 503 || response.status >= 500) {
        await wait(400);
        continue;
      }
      if (!response.ok) {
        localStorage.removeItem(TOKEN);
        localStorage.removeItem(USER);
        return null;
      }
      const data = await response.json() as { user: SessionUser };
      localStorage.setItem(USER, JSON.stringify(data.user));
      return data.user;
    } catch {
      await wait(400);
    }
  }
  return getSessionUser();
}
