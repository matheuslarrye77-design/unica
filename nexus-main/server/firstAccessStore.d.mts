export function mergeFirstAccessPeople(
  people: Record<string, { ramal?: string; birthDate?: string; onboarded?: boolean }>,
  done: Record<string, { birthDate?: string; onboarded?: boolean }>,
): Record<string, { ramal?: string; birthDate?: string; onboarded?: boolean }>;
export function readFirstAccessPeople(dir?: string): Promise<Record<string, { birthDate?: string; onboarded?: boolean }>>;
export function saveFirstAccessPerson(dir: string, userId: string, birthDate: string, email?: string): Promise<boolean>;
