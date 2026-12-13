import { TEAM_FUNCOES, teamRoster, type TeamFuncao, type TeamMember } from '../data/team.js';

export type RosterPerson = {
  id?: string;
  name?: string;
  email?: string;
  ramal?: string;
  funcao?: string;
  role?: string;
  avatar?: string;
  phone?: string;
};

export type RosterPayload = {
  colleagues?: RosterPerson[] | null;
  patches?: Record<string, RosterPerson> | null;
  hidden?: string[] | null;
};

export type DirectoryPerson = TeamMember & { reportNames?: string[] };

export function foldTeam(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/-/g, '');
}

function asFuncao(value: unknown, fallback: TeamFuncao): TeamFuncao {
  return typeof value === 'string' && (TEAM_FUNCOES as readonly string[]).includes(value) ? value as TeamFuncao : fallback;
}

export function mergeTeamRoster(input?: RosterPayload | null, seeds: TeamMember[] = teamRoster): DirectoryPerson[] {
  const hidden = new Set(input?.hidden ?? []);
  const patches = input?.patches ?? {};
  const seeded: DirectoryPerson[] = [];
  for (const person of seeds) {
    if (hidden.has(person.id)) continue;
    const patch = patches[person.id] ?? {};
    const name = String(patch.name ?? '').trim() || person.name;
    const email = String(patch.email ?? person.email).trim().toLowerCase();
    const funcao = asFuncao(patch.funcao, person.funcao);
    const previous = foldTeam(name) === foldTeam(person.name) ? undefined : [person.name];
    seeded.push({
      ...person,
      id: person.id,
      name,
      email,
      ramal: String(patch.ramal ?? person.ramal ?? ''),
      funcao,
      role: String(patch.role ?? person.role ?? funcao),
      avatar: String(patch.avatar ?? person.avatar ?? ''),
      phone: patch.phone == null ? person.phone : String(patch.phone),
      reportNames: previous,
    });
  }
  const seen = new Set(seeded.map((item) => item.id));
  const emails = new Set(seeded.map((item) => item.email));
  const extra: DirectoryPerson[] = [];
  for (const person of input?.colleagues ?? []) {
    const id = String(person.id ?? '').trim();
    const name = String(person.name ?? '').trim();
    const email = String(person.email ?? '').trim().toLowerCase();
    if (!id || !name || hidden.has(id) || seen.has(id) || (email && emails.has(email))) continue;
    const funcao = asFuncao(person.funcao, 'Chat');
    seen.add(id);
    if (email) emails.add(email);
    extra.push({
      id,
      name,
      email,
      ramal: String(person.ramal ?? ''),
      funcao,
      role: String(person.role ?? funcao),
      avatar: String(person.avatar ?? ''),
      phone: person.phone ? String(person.phone) : undefined,
    });
  }
  return [...extra, ...seeded];
}
