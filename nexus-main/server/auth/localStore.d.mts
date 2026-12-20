import type { IncomingMessage } from 'node:http';
import type { AuthStore, PublicUser } from './flow.mjs';

export function createLocalStore(file: string, accounts: PublicUser[]): AuthStore;
export function hasLocalPassword(file: string, email: string): boolean;
export function localPasswordMatches(file: string, email: string, password: string): boolean;
export function setLocalPassword(file: string, email: string, nextPassword: string): boolean;
export function localUserFromRequest(req: IncomingMessage, file: string, accounts: PublicUser[]): PublicUser | null;
