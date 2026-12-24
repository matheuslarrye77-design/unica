import type { AuthResult, PublicUser } from './flow.mjs';

export function fallbackLogin(
  dir: string,
  body: { email?: string; password?: string; remember?: string },
  cookieHeader?: string,
): AuthResult | null;
export function rememberedPasswordLogin(
  dir: string,
  body: { email?: string; password?: string; remember?: string },
  cookieHeader?: string,
): AuthResult | null;
export function localPersonalLogin(
  dir: string,
  body: { email?: string; password?: string },
): AuthResult | null;
export function accountForLogin(dir: string, email: string): PublicUser | null;
export function signedAccountLogin(user: PublicUser | null | undefined): AuthResult | null;
export function rememberedPersonalPassword(
  dir: string,
  email: string,
  cookieHeader?: string,
  remember?: string,
): boolean;
