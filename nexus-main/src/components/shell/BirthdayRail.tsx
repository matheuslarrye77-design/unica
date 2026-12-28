import { Emoji } from '@/components/Emoji';
import { calendarEvents } from '@/data/mockData';
import { celebrationPersonId } from '@/lib/celebrations';
import { birthdayDate, parseAgendaDate, useAgendaEvents } from '@/lib/events';
import { shownAvatar, useLivePhoto } from '@/lib/session';
import { useTeamDirectory } from '@/lib/useTeamDirectory';
import { Cake, ChevronRight } from 'lucide-react';
import { type FC } from 'react';
import { Link } from 'react-router-dom';

function nextBirthday(month: number, day: number, from = new Date()) {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  const thisYear = birthdayDate(from.getFullYear(), month, day).getTime();
  return thisYear >= start ? thisYear : birthdayDate(from.getFullYear() + 1, month, day).getTime();
}

export const BirthdayRail: FC = () => {
  useLivePhoto();
  useTeamDirectory();
  const saved = useAgendaEvents();
  const savedNames = new Set(saved.filter((event) => event.type === 'aniversario' && event.personName).map((event) => event.personName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()));
  const fromCalendar = calendarEvents
    .filter((event) => event.type === 'birthday' && event.personName && !savedNames.has(event.personName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()))
    .map((event) => ({
      id: celebrationPersonId(event.personName ?? ''),
      name: event.personName ?? 'Aniversariante',
      avatar: event.avatar,
      when: nextBirthday(event.date.getMonth(), event.date.getDate()),
    }));
  const fromSaved = saved
    .filter((event) => event.type === 'aniversario' && event.personName)
    .map((event) => {
      const date = parseAgendaDate(event.date);
      return {
        id: event.personId || celebrationPersonId(event.personName),
        name: event.personName,
        avatar: event.avatar,
        when: nextBirthday(date.getMonth(), date.getDate()),
      };
    });
  const upcoming = [...fromSaved, ...fromCalendar].sort((a, b) => a.when - b.when || a.name.localeCompare(b.name, 'pt-BR'));
  const people = upcoming.slice(0, 2).map((person) => ({
    id: person.id,
    name: person.name,
    avatar: person.avatar,
    whenLabel: new Date(person.when).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' }),
  }));

  return (
    <section className="unica-surface shrink-0 px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[13.5px] font-medium">
          <span className="unica-icon h-7 w-7">
            <Cake className="h-3.5 w-3.5" />
          </span>
          Aniversariantes
        </h2>
        <Link to="/calendar?tipo=aniversarios" aria-label="Abrir aniversariantes no calendário" className="rounded-full p-1 text-muted-foreground hover:bg-accent hover:text-foreground">
          <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
      {people.length === 0 ? (
        <p className="mt-2 text-[12.5px] text-muted-foreground">Nenhum aniversário por perto.</p>
      ) : (
        <ul className="mt-1.5 space-y-1.5">
          {people.map((person) => (
            <li key={person.id} className="flex items-center gap-2">
              {shownAvatar(person.id, person.name, person.avatar ?? '') ? <img src={shownAvatar(person.id, person.name, person.avatar ?? '')} alt="" className="h-7 w-7 rounded-full bg-muted object-cover" /> : <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-primary">{person.name.charAt(0)}</span>}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-medium leading-4">{person.name}</span>
                <span className="block truncate text-[11px] text-muted-foreground">{person.whenLabel}</span>
              </span>
              <Link to={`/calendar?tipo=aniversarios&pessoa=${encodeURIComponent(person.id)}`} className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-medium text-primary hover:underline">
                <Emoji emoji="🎉" className="h-3.5 w-3.5" />
                Deixe um Recado
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
