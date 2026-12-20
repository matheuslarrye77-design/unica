import { celebrationPersonId } from '@/lib/celebrations';
import { birthParts, inRecadoWeek } from '@/lib/birthdayWindow';
import { useInstitution } from '@/lib/institution';
import { actor } from '@/lib/session';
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
  const me = actor();
  const [accessDate, setAccessDate] = useState('');
  const [known, setKnown] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    setAccessDate('');
    setKnown([]);
    void fetch('/api/first-access', { credentials: 'include' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { birthDate?: string } | null) => {
        if (alive && data?.birthDate) setAccessDate(data.birthDate);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [me.id]);

  useEffect(() => {
    const found = uniqueDates([
      institution.people[me.id]?.birthDate,
      institution.people[celebrationPersonId(me.name)]?.birthDate,
      accessDate,
    ]);
    if (!found.length) return;
    setKnown((current) => {
      const next = uniqueDates([...current, ...found]);
      if (next.length === current.length && next.every((value, index) => value === current[index])) return current;
      return next;
    });
  }, [institution.people, me.id, me.name, accessDate]);

  return known;
}
