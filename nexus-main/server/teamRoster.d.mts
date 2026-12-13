type RosterPerson = {
  id?: string;
  name?: string;
  email?: string;
  ramal?: string;
  funcao?: string;
  role?: string;
  avatar?: string;
  phone?: string;
};

export type DirectoryPerson = {
  id: string;
  name: string;
  email: string;
  ramal: string;
  funcao: string;
  role: string;
  avatar: string;
  phone?: string;
  reportNames?: string[];
};

export function foldTeam(value: string): string;

export function mergeTeamRoster(
  input?: { colleagues?: RosterPerson[] | null; patches?: Record<string, RosterPerson> | null; hidden?: string[] | null } | null,
  seeds?: RosterPerson[],
): DirectoryPerson[];
