import type { AuthResult, AuthStore } from './flow.mjs';

export function serverSecretKey(env?: NodeJS.ProcessEnv): string;
export function supabaseConfigError(env?: NodeJS.ProcessEnv): AuthResult | null;
export function supabaseAuthStore(env?: NodeJS.ProcessEnv): AuthStore & {
  setPasswordForUser: (userId: string, nextPassword: string) => Promise<boolean>;
  setPasswordForEmail: (email: string, nextPassword: string) => Promise<boolean>;
  ensurePassword: (account: { id?: string; email?: string; name?: string; role?: string; department?: string; avatar?: string }, nextPassword: string) => Promise<boolean>;
  createUser: (account: { id: string; email: string; name?: string; role?: string; department?: string; avatar?: string }, password: string) => Promise<{ created: boolean; exists: boolean }>;
  updateUser: (account: { id: string; email: string; name?: string; role?: string; department?: string }) => Promise<boolean>;
  deleteUser: (userId: string) => Promise<boolean>;
  deleteSessionsForUser: (userId: string) => Promise<void>;
};
