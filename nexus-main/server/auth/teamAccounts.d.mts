import type { PublicUser } from './flow.mjs';

export const INITIAL_TEAM_PASSWORD: string;
export const PREVIOUS_TEAM_PASSWORD: string;
export function teamAccounts(dir: string): PublicUser[];
export function withTeamAccounts(accounts: PublicUser[], dir: string): PublicUser[];
export function findTeamAccount(dir: string, email: string): PublicUser | null;
