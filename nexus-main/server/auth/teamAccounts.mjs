import fs from 'node:fs';
import path from 'node:path';
import { teamRoster } from '../../src/data/team.js';
import { mergeTeamRoster } from '../teamRoster.mjs';

export const INITIAL_TEAM_PASSWORD = 'Senha123@';
export const PREVIOUS_TEAM_PASSWORD = '12345';

function readRoster(dir) {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(dir, 'roster.json'), 'utf8'));
    return {
      colleagues: Array.isArray(parsed.colleagues) ? parsed.colleagues : [],
      patches: parsed.patches && typeof parsed.patches === 'object' ? parsed.patches : {},
      hidden: Array.isArray(parsed.hidden) ? parsed.hidden : [],
    };
  } catch {
    return { colleagues: [], patches: {}, hidden: [] };
  }
}

export function teamAccounts(dir) {
  return mergeTeamRoster(readRoster(dir), teamRoster).map((person) => ({
    id: String(person.id ?? ''),
    name: String(person.name ?? ''),
    email: String(person.email ?? '').trim().toLowerCase(),
    role: String(person.role ?? person.funcao ?? ''),
    department: 'Atendimento',
    avatar: String(person.avatar ?? ''),
  })).filter((person) => person.id && person.email);
}

export function withTeamAccounts(accounts, dir) {
  const seenId = new Set((accounts ?? []).map((account) => String(account.id ?? '')));
  const seenEmail = new Set((accounts ?? []).map((account) => String(account.email ?? '').toLowerCase()));
  const extra = teamAccounts(dir).filter((person) => !seenId.has(person.id) && !seenEmail.has(person.email));
  return [...(accounts ?? []), ...extra];
}

export function findTeamAccount(dir, email) {
  const loginId = String(email ?? '').trim().toLowerCase();
  if (!loginId) return null;
  return teamAccounts(dir).find((person) => person.email === loginId) ?? null;
}
