import { celebrationPersonId } from '@/lib/celebrations';
import { birthdayDate } from '@/lib/events';

export function daysAfterBirthday(month: number, day: number, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let last = birthdayDate(today.getFullYear(), month, day);
  if (last.getTime() > today.getTime()) last = birthdayDate(today.getFullYear() - 1, month, day);
  return Math.round((today.getTime() - last.getTime()) / 86400000);
}

export function inRecadoWeek(month: number, day: number, now = new Date()) {
  const days = daysAfterBirthday(month, day, now);
  return days >= 0 && days <= 7;
}

export function cardSeasonYear(month: number, day: number, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let last = new Date(today.getFullYear(), month, day);
  if (last.getTime() > today.getTime()) last = new Date(today.getFullYear() - 1, month, day);
  const days = Math.round((today.getTime() - last.getTime()) / 86400000);
  if (days >= 0 && days <= 7) return last.getFullYear();
  const upcoming = new Date(today.getFullYear(), month, day);
  return upcoming.getTime() < today.getTime() ? today.getFullYear() + 1 : today.getFullYear();
}

export function birthParts(value: string | undefined) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? '').trim());
  if (!match) return null;
  return { month: Number(match[2]) - 1, day: Number(match[3]) };
}

export function isBirthdayPerson(person: { id: string; name: string }, user: { id: string; name: string }) {
  return person.id === user.id || person.id === celebrationPersonId(user.name) || person.name === user.name;
}
