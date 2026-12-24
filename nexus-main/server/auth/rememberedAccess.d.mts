export const ACCESS_COOKIE: string;
export const PASSWORD_COOKIE: string;
export const REMEMBER_SECONDS: number;
export function accessCookie(userId: string, birthDate: string, env?: NodeJS.ProcessEnv): string;
export function passwordCookie(email: string, password: string, env?: NodeJS.ProcessEnv): string;
export function readAccessCookie(
  cookieHeader: string | undefined,
  userId: string,
  env?: NodeJS.ProcessEnv,
): { birthDate: string; onboarded: true } | null;
export function passwordCookieMatches(
  cookieHeader: string | undefined,
  email: string,
  password: string,
  env?: NodeJS.ProcessEnv,
): boolean;
