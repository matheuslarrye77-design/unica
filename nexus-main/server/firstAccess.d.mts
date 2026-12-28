import type { IncomingMessage, ServerResponse } from 'node:http';

export type FirstAccessUser = {
  id: string;
  email?: string;
};

export function passwordRules(password: string): { up: boolean; len: boolean; num: boolean };
export function passwordOk(password: string): boolean;
export function validBirthDate(value: string, now?: Date): string;
export function personNeedsFirstAccess(person: { onboarded?: boolean; birthDate?: string } | undefined): boolean;
export function readFirstAccess(dir: string, userId: string, done?: Record<string, { birthDate?: string; onboarded?: boolean }>, email?: string): Promise<{ needed: boolean; birthDate: string }>;
export function saveFirstAccess(dir: string, userId: string, birthDate: string): Promise<Record<string, { ramal?: string; birthDate?: string; onboarded?: boolean }> | null>;
export function respondFirstAccess(
  req: IncomingMessage,
  res: ServerResponse,
  options: {
    dir: string;
    user: FirstAccessUser | null;
    setPassword: (user: FirstAccessUser, password: string) => Promise<boolean>;
    persist?: (dir: string) => Promise<boolean>;
    readDone?: (dir: string) => Promise<Record<string, { birthDate?: string; onboarded?: boolean }>>;
    writeDone?: (dir: string, userId: string, birthDate: string, email?: string) => Promise<boolean>;
  },
): Promise<void>;
