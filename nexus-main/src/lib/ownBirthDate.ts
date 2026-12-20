import { celebrationPersonId } from '@/lib/celebrations';
import { birthParts, inRecadoWeek, isBirthdayPerson } from '@/lib/birthdayWindow';
import { useInstitution } from '@/lib/institution';
import { actor } from '@/lib/session';
import { useTeamDirectory } from '@/lib/useTeamDirectory';
import { useEffect, useState } from 'react';

function uniqueDates(values: Array<string | undefined>) {
  return [...new Set(values.map((value) => String(value ?? '').trim()).filter((value) => Boolean(birthParts(value))))];
}

export function recadoBirth(dates: string[], now = new Date()) {
  for (const value of dates) {
    const birth = birthParts(value);
    if (birth && inRecadoWeek(birth.month, birth.day, now)) return birth;
  }
  return null;
}

export function useOwnBirthDates() {
  const institution = useInstitution();
  const roster = useTeamDirectory();
  const me = actor();
  const [accessDate, setAccessDate] = useState('');
  const [known, setKnown] = useState<string[]>([]);
  const savedDate = institution.people[me.id]?.birthDate ?? '';

  useEffect(() => {
    let alive = true;
    setAccessDate('');
    void fetch('/api/first-access', { credentials: 'include' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { birthDate?: string } | null) => {
        if (alive && data?.birthDate) setAccessDate(data.birthDate);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [me.id, savedDate]);

  useEffect(() => {
    const ids = new Set([me.id, celebrationPersonId(me.name)]);
    for (const person of roster) {
      if (isBirthdayPerson(person, me)) ids.add(person.id);
    }
    const found = uniqueDates([
      ...[...ids].map((id) => institution.people[id]?.birthDate),
      accessDate,
    ]);
    setKnown((current) => {
      if (!found.length) return current;
      if (found.length === current.length && found.every((value, index) => value === current[index])) return current;
      return found;
    });
  }, [institution.people, roster, me.id, me.name, accessDate]);

  return known;
}
