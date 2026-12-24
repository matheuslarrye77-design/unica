import type { AuthResult } from './flow.mjs';

export function fallbackLogin(
  dir: string,
  body: { email?: string; password?: string },
  cookieHeader?: string,
): AuthResult | null;
export function rememberedPasswordLogin(
  dir: string,
  body: { email?: string; password?: string },
  cookieHeader?: string,
): AuthResult | null;
export function localPersonalLogin(
  dir: string,
  body: { email?: string; password?: string },
): AuthResult | null;
