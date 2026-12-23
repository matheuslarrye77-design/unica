import type { AuthResult } from './flow.mjs';

export function fallbackLogin(
  dir: string,
  body: { email?: string; password?: string },
): AuthResult | null;
