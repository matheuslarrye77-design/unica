export const ACCESS_COOKIE: string;
export const PASSWORD_COOKIE: string;
export const REMEMBER_SECONDS: number;
export function accessCookie(userId: string, birthDate: string, env?: NodeJS.ProcessEnv, email?: string): string;
export function passwordCookie(email: string, password: string, env?: NodeJS.ProcessEnv): string;
export function passwordToken(email: string, password: string, env?: NodeJS.ProcessEnv): string;
export function readAccessCookie(
  cookieHeader: string | undefined,
  userId: string,
  env?: NodeJS.ProcessEnv,
  email?: string,
): { birthDate: string; onboarded: true } | null;
export function readPasswordCookie(
  cookieHeader: string | undefined,
  env?: NodeJS.ProcessEnv,
): { email?: string; salt?: string; hash?: string } | null;
export function passwordCookieMatches(
  cookieHeader: string | undefined,
  email: string,
  password: string,
  env?: NodeJS.ProcessEnv,
): boolean;
export function readPasswordToken(
  token: string | undefined,
  env?: NodeJS.ProcessEnv,
): { email?: string; salt?: string; hash?: string; personal?: boolean } | null;
export function passwordTokenMatches(
  token: string | undefined,
  email: string,
  password: string,
  env?: NodeJS.ProcessEnv,
): boolean;
export function holdsPersonalPassword(
  record: { email?: string; salt?: string; hash?: string; personal?: boolean } | null | undefined,
  email: string,
  teamPasswords?: string[],
): boolean;
export function keepPersonalPasswordCookie(
  cookieHeader: string | undefined,
  email: string,
  password: string,
  teamPasswords?: string[],
): boolean;
export function refreshAccessCookie(
  cookieHeader: string | undefined,
  user: { id?: string; email?: string } | undefined,
  env?: NodeJS.ProcessEnv,
): string;
