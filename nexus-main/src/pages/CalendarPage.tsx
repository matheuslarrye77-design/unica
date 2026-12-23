import { Header } from '@/components/Header';
import { calendarEvents, type CalendarEvent } from '@/data/mockData';
import { teamRoster } from '@/data/team';
import { cn } from '@/lib/utils';
import { directoryPeople, isLeader, useInstitution, wallpaperUrl, type CalendarTheme } from '@/lib/institution';
import { Calendar, Cake, ChevronLeft, ChevronRight, Pencil, Plus, Trash2, X } from 'lucide-react';
import { PageHero } from '@/components/social/LilacWash';
import { BirthdayTicket } from '@/components/celebrations/BirthdayTicket';
import { EventDialog } from '@/components/calendar/EventDialog';
import { agendaParts, birthdayAnchor, birthdayDate, deleteEvent, notifyEvents, parseAgendaDate, readDeletedEvents, useAgendaEvents, type AgendaEvent } from '@/lib/events';
import { useTeamDirectory } from '@/lib/useTeamDirectory';
import { toast } from 'sonner';
import { actor } from '@/lib/session';
import { usePageSearch } from '@/lib/pageSearch';
import { useEffect, useMemo, useRef, useState, type FC } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';

type BirthdayDisplay = 'name' | 'photo' | 'both';

const DISPLAY_KEY = 'unica-birthday-display';
const weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const weekdayLetters = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const weekNames = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

function loadDisplay(): BirthdayDisplay {
  const stored = localStorage.getItem(DISPLAY_KEY);
  if (stored === 'name' || stored === 'photo' || stored === 'both') return stored;
  return 'both';
}

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function skinStyle(theme: CalendarTheme, hasWallpaper: boolean, version: number) {
  if (!hasWallpaper) return undefined;
  void theme;
  return {
    backgroundImage: `linear-gradient(var(--card), color-mix(in oklch, var(--card) 86%, transparent)), url("${wallpaperUrl(version)}")`,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
  };
}

function eventTone(event: CalendarEvent) {
  if (event.type === 'birthday') return 'bg-[#EDE7FE] text-[#8A4A66]';
  if (event.category === 'Treinamento') return 'bg-[#E7F6EE] text-[#2E6B48]';
  if (event.category === 'Reunião') return 'bg-[#F3E8FA] text-[#3600C2]';
  return 'bg-[#F8F3E4] text-[#7A6230]';
}

function fold(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function nextBirthday(date: Date, from = new Date()) {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  const same = birthdayDate(from.getFullYear(), date.getMonth(), date.getDate()).getTime();
  return same >= start ? same : birthdayDate(from.getFullYear() + 1, date.getMonth(), date.getDate()).getTime();
}

function showInYear(event: CalendarEvent, year: number) {
  if (event.type !== 'birthday') return event;
  return { ...event, date: birthdayDate(year, event.date.getMonth(), event.date.getDate()) };
}

export const CalendarPage: FC<{ embedded?: boolean; compact?: boolean; page?: boolean; rail?: boolean }> = ({ embedded = false, compact = false, page = false, rail = false }) => {
  const [params, setParams] = useSearchParams();
  const birthdaysFocus = params.get('tipo') === 'aniversarios';
  const [currentDate, setCurrentDate] = useState(new Date());
  const { query } = usePageSearch();
  const [category, setCategory] = useState('all');
  const [display, setDisplay] = useState<BirthdayDisplay>(loadDisplay);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [selectedDay, setSelectedDay] = useState<number | null>(new Date().getDate());
  const [hoverDay, setHoverDay] = useState<{ day: number; top: number; left: number } | null>(null);
  const [pinnedDay, setPinnedDay] = useState<number | null>(null);
  const [openDetail, setOpenDetail] = useState<string | null>(null);
  const [active, setActive] = useState<{ event: CalendarEvent; top: number; left: number } | null>(null);
  const [pile, setPile] = useState<{ events: CalendarEvent[]; top: number; left: number } | null>(null);
  const [hint, setHint] = useState<{ text: string; top: number; left: number; below: boolean } | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const institution = useInstitution();
  const theme = institution.settings.calendar.theme;
  const savedEvents = useAgendaEvents();
  const roster = useTeamDirectory();
  const me = actor();
  const leader = isLeader(me);
  function canEditSaved(id: string) {
    const item = savedEvents.find((event) => event.id === id);
    if (!item || item.type === 'aniversario') return false;
    return leader || item.ownerId === me.id;
  }
  function openEditorFor(id: string) {
    const item = savedEvents.find((event) => event.id === id) ?? null;
    if (!item || item.type === 'aniversario') return;
    setEditingEvent(item);
    setPinnedDay(null);
    setHoverDay(null);
    setActive(null);
    setEditorOpen(true);
  }
  function removeSaved(id: string) {
    if (!canEditSaved(id) || !window.confirm('Excluir este evento?')) return;
    void deleteEvent(id).then(() => {
      localStorage.setItem('unica-events-deleted', JSON.stringify([...new Set([...readDeletedEvents(), id])]));
      notifyEvents();
      setPinnedDay(null);
      setHoverDay(null);
      setActive(null);
    }).catch(() => toast.error('Não foi possível excluir.'));
  }
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<AgendaEvent | null>(null);
  const [createType, setCreateType] = useState<'reuniao' | 'aniversario'>('reuniao');

  useEffect(() => {
    if (birthdaysFocus) setLeftOpen(true);
  }, [birthdaysFocus]);

  useEffect(() => {
    if (pinnedDay == null) return;
    const clear = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('.cal-pop') || target?.closest('.cal-day')) return;
      setPinnedDay(null);
      setHoverDay(null);
      setOpenDetail(null);
    };
    document.addEventListener('mousedown', clear);
    return () => document.removeEventListener('mousedown', clear);
  }, [pinnedDay]);

  useEffect(() => {
    if (!page) return;
    const hide = () => { if (pinnedDay == null) setHoverDay(null); };
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  }, [page, pinnedDay]);

  useEffect(() => {
    localStorage.setItem(DISPLAY_KEY, display);
  }, [display]);

  useEffect(() => {
    if (!active && !pile) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setActive(null);
        setPile(null);
      }
    }
    function onClick(event: MouseEvent) {
      const dialog = dialogRef.current;
      if (dialog && event.target instanceof Node && dialog.contains(event.target)) return;
      setActive(null);
      setPile(null);
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onClick);
    };
  }, [active, pile]);

  const categories = useMemo(
    () => ['all', ...Array.from(new Set(calendarEvents.map((event) => event.category).filter(Boolean))) as string[]],
    [],
  );

  const catalog = useMemo(() => {
    const savedBirthdays = savedEvents.filter((event) => event.type === 'aniversario' && event.personName);
    const savedNames = new Set(savedBirthdays.map((event) => fold(event.personName)));
    const deleted = new Set(readDeletedEvents());
    const list: CalendarEvent[] = calendarEvents.filter((event) => !deleted.has(event.id) && !(event.type === 'birthday' && event.personName && savedNames.has(fold(event.personName))));
    for (const event of savedEvents) {
      const parsed = parseAgendaDate(event.date);
      if (event.type === 'aniversario') {
        if (!event.personName) continue;
        const parts = agendaParts(event.date);
        list.push({
          id: event.id,
          title: `Aniversário de ${event.personName}`,
          date: birthdayAnchor(parts.month, parts.day),
          type: 'birthday',
          personName: event.personName,
          avatar: event.avatar,
          description: event.description,
          category: 'Aniversário',
        });
        continue;
      }
      list.push({
        id: event.id,
        title: event.title,
        date: parsed,
        type: 'event',
        time: [event.startTime, event.endTime].filter(Boolean).join(' – '),
        place: event.place,
        description: event.description,
        category: event.type === 'reuniao' ? 'Reunião' : event.type === 'ferias' ? 'Férias' : event.type === 'folga' ? 'Folga' : event.type === 'outro' ? 'Outro' : 'Evento',
        participants: event.everyone
          ? ['Todos os colaboradores']
          : (event.participantIds ?? []).map((id) => directoryPeople.find((person) => person.id === id)?.name ?? roster.find((person) => person.id === id)?.name ?? teamRoster.find((person) => person.id === id)?.name).filter((name): name is string => Boolean(name)),
      });
    }
    const knownNames = new Set(list.filter((event) => event.type === 'birthday' && event.personName).map((event) => fold(event.personName ?? '')));
    const knownIds = new Set(savedBirthdays.map((event) => event.personId).filter(Boolean));
    for (const [id, person] of Object.entries(institution.people)) {
      if (!person.birthDate || knownIds.has(id)) continue;
      const name = roster.find((item) => item.id === id)?.name
        ?? directoryPeople.find((item) => item.id === id)?.name
        ?? '';
      if (!name || knownNames.has(fold(name))) continue;
      const parts = agendaParts(person.birthDate);
      list.push({
        id: `perfil-${id}`,
        title: `Aniversário de ${name}`,
        date: birthdayAnchor(parts.month, parts.day),
        type: 'birthday',
        personName: name,
        description: 'Data registrada no perfil.',
        category: 'Aniversário',
      });
      knownNames.add(fold(name));
    }
    return list;
  }, [savedEvents, institution.people, roster]);

  const monthEvents = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    return catalog.map((event) => showInYear(event, year)).filter((event) => event.date.getFullYear() === year && event.date.getMonth() === month);
  }, [catalog, currentDate]);

  const visibleEvents = monthEvents.filter((event) => {
    const text = fold(`${event.title} ${event.description ?? ''} ${event.personName ?? ''} ${event.place ?? ''} ${event.owner ?? ''} ${event.category ?? ''} ${event.time ?? ''} ${(event.participants ?? []).join(' ')}`);
    const matchesQuery = text.includes(fold(query.trim()));
    const matchesCategory = category === 'all' || event.category === category;
    return matchesQuery && matchesCategory;
  });

  useEffect(() => {
    const text = fold(query.trim());
    if (!text || !page) return;
    setCurrentDate((current) => {
      const year = current.getFullYear();
      const month = current.getMonth();
      const hits = catalog.flatMap((event) => {
        const haystack = fold(`${event.title} ${event.description ?? ''} ${event.personName ?? ''} ${event.place ?? ''} ${event.owner ?? ''} ${event.category ?? ''} ${event.time ?? ''} ${(event.participants ?? []).join(' ')}`);
        if (!haystack.includes(text) || (category !== 'all' && event.category !== category)) return [];
        if (event.type === 'birthday') return [birthdayDate(year, event.date.getMonth(), event.date.getDate()), birthdayDate(year + 1, event.date.getMonth(), event.date.getDate())];
        return [event.date];
      });
      if (hits.some((date) => date.getFullYear() === year && date.getMonth() === month)) return current;
      const start = new Date(year, month, 1).getTime();
      const future = hits.filter((date) => date.getTime() >= start).sort((a, b) => a.getTime() - b.getTime())[0];
      const past = hits.filter((date) => date.getTime() < start).sort((a, b) => b.getTime() - a.getTime())[0];
      const pick = future ?? past;
      return pick ? new Date(pick.getFullYear(), pick.getMonth(), 1) : current;
    });
  }, [query, catalog, category, page]);

  const today = new Date();
  const birthdays = [...visibleEvents]
    .filter((event) => event.type === 'birthday')
    .sort((a, b) => nextBirthday(a.date) - nextBirthday(b.date));
  const todayBirthdays = birthdays.filter((event) => sameDay(event.date, today));
  const upcomingBirthdays = birthdays.filter((event) => !sameDay(event.date, today));

  const upcoming = [...visibleEvents]
    .filter((event) => event.type !== 'birthday' && event.date.getTime() >= new Date().setHours(0, 0, 0, 0))
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(0, 4);

  function eventsOn(day: number) {
    const target = new Date(currentDate.getFullYear(), currentDate.getMonth(), day);
    return visibleEvents.filter((event) => sameDay(event.date, target));
  }

  function eventsOnDate(date: Date) {
    return catalog.map((event) => showInYear(event, date.getFullYear())).filter((event) => sameDay(event.date, date));
  }

  function dayReason(events: CalendarEvent[]) {
    return events.map((event) => {
      if (event.type === 'birthday') return `Aniversário de ${event.personName ?? 'colaborador'}`;
      const when = [event.time, event.place].filter(Boolean).join(' · ');
      return [event.title, when, event.description].filter(Boolean).join('\n');
    }).join('\n\n');
  }

  function openEvent(event: CalendarEvent, anchor: HTMLElement) {
    const rect = anchor.getBoundingClientRect();
    const left = Math.min(rect.left, window.innerWidth - 320);
    const top = Math.min(rect.bottom + 8, window.innerHeight - 280);
    setActive({ event, top: Math.max(72, top), left: Math.max(16, left) });
  }

  function shiftMonth(direction: -1 | 1) {
    setCurrentDate((current) => new Date(current.getFullYear(), current.getMonth() + direction, 1));
    setSelectedDay(null);
    setPinnedDay(null);
    setHoverDay(null);
    setOpenDetail(null);
    setActive(null);
  }

  function shiftWeek(direction: -1 | 1) {
    setCurrentDate((current) => {
      const next = new Date(current);
      next.setDate(current.getDate() + direction * 7);
      return next;
    });
    setActive(null);
  }

  const daysInMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0).getDate();
  const firstWeekday = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1).getDay();
  const selectedEvents = selectedDay ? eventsOn(selectedDay) : [];
  const monthLabel = (() => { const label = currentDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return label.charAt(0).toUpperCase() + label.slice(1); })();

  if (rail) {
    const initials = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
    const weekStart = new Date(currentDate);
    weekStart.setDate(currentDate.getDate() - currentDate.getDay());
    const week = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(weekStart);
      date.setDate(weekStart.getDate() + index);
      return date;
    });
    const rangeLabel = `${week[0].getDate()}–${week[6].getDate()} ${week[6].toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}`;
    return (
      <>
        <section className="unica-surface shrink-0 px-3 py-2.5">
          <div className="flex items-center justify-between gap-1">
            <h2 className="flex min-w-0 items-center gap-1.5 text-[13px] font-medium">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-primary" />
              <Link to="/calendar" className="truncate hover:text-primary">{rangeLabel}</Link>
            </h2>
            <div className="flex shrink-0 items-center">
              <button type="button" onClick={() => shiftWeek(-1)} aria-label="Semana anterior" className="flex h-6 w-6 items-center justify-center rounded-[8px] text-muted-foreground hover:bg-accent hover:text-foreground"><ChevronLeft className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => shiftWeek(1)} aria-label="Próxima semana" className="flex h-6 w-6 items-center justify-center rounded-[8px] text-muted-foreground hover:bg-accent hover:text-foreground"><ChevronRight className="h-3.5 w-3.5" /></button>
            </div>
          </div>
          <div className="mt-2 grid grid-cols-7 text-center">
            {week.map((date, index) => {
              const dayEvents = eventsOnDate(date);
              const isCurrent = sameDay(date, today);
              return (
                <button
                  key={date.toISOString()}
                  type="button"
                  title={dayEvents.length > 0 ? dayReason(dayEvents) : undefined}
                  onMouseEnter={(hover) => {
                    if (dayEvents.length === 0) return;
                    const rect = hover.currentTarget.getBoundingClientRect();
                    const below = rect.top < 110;
                    setHint({ text: dayReason(dayEvents), top: below ? rect.bottom + 8 : rect.top - 6, left: rect.left + rect.width / 2, below });
                  }}
                  onMouseLeave={() => setHint(null)}
                  onClick={(click) => {
                    if (dayEvents.length === 1) openEvent(dayEvents[0], click.currentTarget);
                    else if (dayEvents.length > 1) {
                      const rect = click.currentTarget.getBoundingClientRect();
                      setPile({ events: dayEvents, top: Math.min(rect.bottom + 8, window.innerHeight - 220), left: Math.max(16, Math.min(rect.left, window.innerWidth - 300)) });
                    }
                  }}
                  className="flex flex-col items-center gap-1 py-1"
                >
                  <span className="text-[10px] font-medium text-muted-foreground">{initials[index]}</span>
                  <span className={cn('flex h-7 w-7 items-center justify-center rounded-full text-[12px]', isCurrent && 'bg-primary font-medium text-primary-foreground')}>{date.getDate()}</span>
                  <span className={cn('h-1 w-1 rounded-full', dayEvents.length > 0 ? 'bg-primary' : 'bg-transparent')} />
                </button>
              );
            })}
          </div>
        </section>
        {hint ? createPortal(
          <div role="tooltip" className={cn('pointer-events-none fixed z-[80] max-w-[240px] -translate-x-1/2 whitespace-pre-line rounded-lg bg-foreground px-2.5 py-1.5 text-left text-[11px] font-medium leading-4 text-background shadow-lg', hint.below ? 'translate-y-0' : '-translate-y-full')} style={{ top: hint.top, left: hint.left }}>
            {hint.text}
          </div>,
          document.body,
        ) : null}
        {pile ? (
          <div ref={dialogRef} role="dialog" aria-label="Eventos do dia" className="fixed z-50 w-72 rounded-xl border bg-card p-4 text-sm shadow-lg" style={{ top: pile.top, left: pile.left }} onClick={(event) => event.stopPropagation()}>
            <button type="button" aria-label="Fechar" className="absolute top-2 right-2 rounded-md p-1 text-muted-foreground hover:bg-muted" onClick={() => setPile(null)}><X className="h-4 w-4" /></button>
            <p className="pr-6 text-xs font-medium text-primary">Neste dia</p>
            <div className="mt-2 space-y-1">
              {pile.events.map((event) => (
                <button key={event.id} type="button" className="block w-full truncate rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted" onClick={(click) => { setPile(null); openEvent(event, click.currentTarget); }}>{event.type === 'birthday' ? `Aniversário de ${event.personName?.split(' ')[0]}` : event.title}</button>
              ))}
            </div>
          </div>
        ) : null}
        {active ? (
          <div ref={dialogRef} role="dialog" aria-label={active.event.title} className="fixed z-50 w-72 rounded-xl border bg-card p-4 text-sm shadow-lg" style={{ top: active.top, left: active.left }} onClick={(event) => event.stopPropagation()}>
            <button type="button" aria-label="Fechar" className="absolute top-2 right-2 rounded-md p-1 text-muted-foreground hover:bg-muted" onClick={() => setActive(null)}><X className="h-4 w-4" /></button>
            <p className="pr-6 text-xs font-medium text-primary">{active.event.category ?? 'Evento'}</p>
            <h2 className="mt-1 text-base font-semibold">{active.event.type === 'birthday' ? `Aniversário de ${active.event.personName}` : active.event.title}</h2>
            {active.event.description ? <p className="mt-3 leading-5 text-muted-foreground">{active.event.description}</p> : null}
          </div>
        ) : null}
      </>
    );
  }

  if (page) {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const previousCount = new Date(year, month, 0).getDate();
    const cells: { day: number; outside: boolean }[] = [];
    for (let index = firstWeekday - 1; index >= 0; index -= 1) cells.push({ day: previousCount - index, outside: true });
    for (let day = 1; day <= daysInMonth; day += 1) cells.push({ day, outside: false });
    let nextDay = 1;
    while (cells.length % 7 !== 0) cells.push({ day: nextDay++, outside: true });
    const openBirthdays = () => {
      const next = new URLSearchParams(params);
      next.set('tipo', 'aniversarios');
      next.delete('pessoa');
      setParams(next);
    };
    const openCalendar = () => {
      const next = new URLSearchParams(params);
      next.delete('tipo');
      next.delete('escopo');
      next.delete('pessoa');
      next.delete('edicao');
      setParams(next);
    };
    const pinDay = (day: number, box: DOMRect) => {
      const events = eventsOn(day);
      setSelectedDay(day);
      setActive(null);
      setPile(null);
      setOpenDetail(null);
      if (!events.length) {
        setPinnedDay(null);
        setHoverDay(null);
        return;
      }
      const width = 300;
      let left = box.right + 10;
      if (left + width > window.innerWidth - 12) left = box.left - width - 10;
      setPinnedDay(day);
      setHoverDay({ day, top: Math.min(Math.max(12, box.top), window.innerHeight - 280), left });
    };
    return (
      <div id="calendario" className="min-w-0">
        <PageHero
          align="start"
          title={<button type="button" onClick={openCalendar} className="text-left">Calendário</button>}
          subtitle={birthdaysFocus ? undefined : 'Acompanhe seus compromissos, eventos e aniversários da equipe.'}
          aside={
            <div className="flex shrink-0 items-center gap-2">
              <button type="button" aria-label={birthdaysFocus ? 'Voltar ao calendário' : 'Aniversários'} aria-pressed={birthdaysFocus} onClick={birthdaysFocus ? openCalendar : openBirthdays} className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600">
                {birthdaysFocus ? <Calendar className="h-4 w-4" strokeWidth={1.75} /> : <Cake className="h-4 w-4" strokeWidth={1.75} />}
              </button>
              <button type="button" onClick={() => { setEditingEvent(null); setCreateType('reuniao'); setEditorOpen(true); }} className="inline-flex h-11 items-center gap-2 rounded-2xl bg-blue-600 px-4 text-base font-semibold text-white shadow-[0_10px_15px_-3px_rgba(37,99,235,0.25),0_4px_6px_-4px_rgba(37,99,235,0.25)] hover:bg-blue-500">
                <Plus className="h-4 w-4" /> Novo evento
              </button>
            </div>
          }
        />
        {birthdaysFocus ? <BirthdayTicket /> : <>
        <div className="mt-5 rounded-[32px] bg-white p-6 shadow-[12px_12px_28px_#d6deeb,-10px_-10px_24px_#fff] sm:p-7">
          <div className="flex items-center justify-between">
            <button type="button" aria-label="Mês anterior" onClick={() => { setHoverDay(null); shiftMonth(-1); }} className="grid h-11 w-11 place-items-center rounded-[11px] bg-[#6644e0] text-white shadow-[0_8px_18px_-8px_rgba(102,68,224,0.8)] hover:bg-[#4f33b8]"><ChevronLeft className="h-4 w-4" /></button>
            <div className="text-center">
              <p className="font-[family-name:var(--ds-font)] text-4xl font-bold tracking-tight text-gray-800">{(() => { const name = currentDate.toLocaleDateString('pt-BR', { month: 'long' }); return name.charAt(0).toUpperCase() + name.slice(1); })()}</p>
              <p className="mt-1 font-[family-name:var(--ds-font)] text-sm font-medium tracking-tight text-gray-500">{year}</p>
            </div>
            <button type="button" aria-label="Próximo mês" onClick={() => { setHoverDay(null); shiftMonth(1); }} className="grid h-11 w-11 place-items-center rounded-[11px] bg-[#6644e0] text-white shadow-[0_8px_18px_-8px_rgba(102,68,224,0.8)] hover:bg-[#4f33b8]"><ChevronRight className="h-4 w-4" /></button>
          </div>
          <div className="relative mt-6 grid grid-cols-7 border-b border-[#eceff5] pb-3 text-center text-[13px] font-bold text-[#12274a]">
            {weekdayLetters.map((day, index) => <div key={`${day}-${index}`} className={index % 6 === 0 ? 'text-[#f0647a]' : undefined}>{day}</div>)}
          </div>
          <div className="cal-grid relative mt-4 grid grid-cols-7 gap-2" onMouseLeave={() => { if (pinnedDay == null) setHoverDay(null); }}>
            {cells.map((cell, index) => {
              const dayEvents = cell.outside ? [] : eventsOn(cell.day);
              const date = new Date(year, month, cell.day);
              const weekend = date.getDay() === 0 || date.getDay() === 6;
              const isCurrent = !cell.outside && sameDay(date, today);
              const picked = !cell.outside && selectedDay === cell.day;
              return (
                <div
                  key={`${cell.outside}-${cell.day}-${index}`}
                  role="gridcell"
                  tabIndex={cell.outside ? -1 : 0}
                  onMouseEnter={(event) => {
                    if (pinnedDay != null || cell.outside || dayEvents.length === 0) { if (pinnedDay == null) setHoverDay(null); return; }
                    const rect = event.currentTarget.getBoundingClientRect();
      const width = 300;
      let left = rect.right + 10;
      if (left + width > window.innerWidth - 12) left = rect.left - width - 10;
                    setHoverDay({ day: cell.day, top: Math.min(Math.max(12, rect.top), window.innerHeight - 220), left });
                  }}
                  onClick={(click) => { if (!cell.outside) pinDay(cell.day, click.currentTarget.getBoundingClientRect()); }}
                  className={cn('cal-day flex min-h-[132px] flex-col gap-1.5 rounded-[26px] p-2', cell.outside ? 'bg-transparent' : 'bg-white hover:shadow-[5px_5px_12px_#d6deeb,-5px_-5px_12px_#fff]')}
                >
                  <p className={cn('grid h-8 w-8 place-items-center rounded-full text-sm', cell.outside ? 'font-normal text-[#8a97ad]' : weekend ? 'text-[#f0647a]' : 'text-[#12274a]', isCurrent && 'shadow-[inset_0_0_0_1.5px_#4cd1d4]', picked && 'bg-white font-bold shadow-[4px_4px_9px_#d6deeb,-4px_-4px_9px_#fff]')}>{cell.day}</p>
                  <div className="grid gap-1">
                    {dayEvents.slice(0, 2).map((event) => {
                      const birthday = event.type === 'birthday';
                      const first = event.personName?.split(' ')[0];
                      return (
                        <button key={event.id} type="button" onClick={(click) => { click.stopPropagation(); const day = click.currentTarget.closest('.cal-day'); if (day) pinDay(cell.day, day.getBoundingClientRect()); }} className="cal-pill flex min-w-0 items-center gap-2 rounded-[18px] bg-white px-2.5 py-1.5 text-left shadow-[3px_3px_7px_#d6deeb,-3px_-3px_7px_#fff]">
                          {birthday && event.avatar ? <img src={event.avatar} alt="" className="h-4 w-4 shrink-0 rounded-full" /> : <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', birthday ? 'bg-[#f59aa8]' : 'bg-[#4cd1d4]')} />}
                          <span className="min-w-0">
                            <span className="block truncate text-[12px] font-medium text-[#12274a]">{birthday ? first : event.title}</span>
                            <span className="block truncate text-[10.5px] text-[#8a97ad]">{birthday ? 'Aniversário' : [event.time, event.place].filter(Boolean).join(' · ')}</span>
                          </span>
                        </button>
                      );
                    })}
                    {dayEvents.length > 2 ? <p className="cal-more pl-3 text-[11px] text-[#8a97ad]">+{dayEvents.length - 2} mais</p> : null}
                  </div>
                  {dayEvents.length > 0 ? <span className="cal-dots absolute bottom-1 left-0 right-0 justify-center gap-[3px]">{dayEvents.slice(0, 3).map((event) => <i key={event.id} className={cn('h-[5px] w-[5px] rounded-full', event.type === 'birthday' ? 'bg-[#f59aa8]' : 'bg-[#4cd1d4]')} />)}</span> : null}
                </div>
              );
            })}
          </div>
        </div>
        {selectedDay ? (
          <div className="cal-mobile mt-5 rounded-[32px] bg-white p-5 shadow-[12px_12px_28px_#d6deeb,-10px_-10px_24px_#fff]">
            <p className="font-[family-name:var(--ds-font)] text-[22px] font-bold tracking-tight text-gray-800">{selectedDay} de {currentDate.toLocaleDateString('pt-BR', { month: 'long' })}</p>
            <p className="mb-3.5 text-[13px] text-[#8a97ad]">{weekNames[new Date(year, month, selectedDay).getDay()]}</p>
            {eventsOn(selectedDay).length === 0 ? <p className="text-sm text-[#8a97ad]">Nada marcado para este dia.</p> : eventsOn(selectedDay).map((event) => (
              <div key={event.id} className="mb-2.5 flex items-center gap-3.5 rounded-[20px] px-4 py-3 shadow-[inset_3px_3px_8px_#d6deeb,inset_-3px_-3px_8px_#fff] last:mb-0">
                <span className={cn('w-1 self-stretch rounded', event.type === 'birthday' ? 'bg-[#f59aa8]' : 'bg-[#4cd1d4]')} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium">{event.type === 'birthday' ? event.personName : event.title}</span>
                  <span className="block text-[12.5px] text-[#8a97ad]">{event.type === 'birthday' ? 'Aniversário' : event.place}</span>
                </span>
                {event.time ? <time className="text-[13px] font-bold">{event.time}</time> : null}
                {event.type !== 'birthday' && canEditSaved(event.id) ? (
                  <span className="flex shrink-0 gap-1.5">
                    <button type="button" aria-label="Editar evento" onClick={() => openEditorFor(event.id)} className="grid h-8 w-8 place-items-center rounded-[11px] bg-white text-[#4a4560] shadow-[3px_3px_7px_#d6deeb,-3px_-3px_7px_#fff,0_0_0_1px_#e8e4f4] hover:bg-[#f6f3ff] hover:text-[#4f33b8]"><Pencil className="h-3.5 w-3.5" /></button>
                    <button type="button" aria-label="Excluir evento" onClick={() => removeSaved(event.id)} className="grid h-8 w-8 place-items-center rounded-[11px] bg-white text-[#4a4560] shadow-[3px_3px_7px_#d6deeb,-3px_-3px_7px_#fff,0_0_0_1px_#e8e4f4] hover:bg-[#fff5f6] hover:text-[#D6334B]"><Trash2 className="h-3.5 w-3.5" /></button>
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
        {hoverDay && pinnedDay === hoverDay.day && eventsOn(hoverDay.day).length > 0 ? (
          <div className="cal-pop fixed z-40 max-h-[70vh] w-[300px] overflow-y-auto rounded-[26px] bg-white p-[18px] shadow-[14px_14px_30px_#d6deeb,-8px_-8px_22px_#fff]" style={{ top: hoverDay.top, left: hoverDay.left }} onMouseDown={(event) => event.stopPropagation()}>
            <p className="font-[family-name:var(--ds-font)] text-[19px] font-bold tracking-tight text-gray-800">{hoverDay.day} de {currentDate.toLocaleDateString('pt-BR', { month: 'long' })}</p>
            <p className="mb-3 text-xs text-[#8a97ad]">{weekNames[new Date(year, month, hoverDay.day).getDay()]} · {eventsOn(hoverDay.day).length} {eventsOn(hoverDay.day).length > 1 ? 'eventos' : 'evento'}</p>
            {eventsOn(hoverDay.day).map((event) => {
              const open = openDetail === event.id;
              return (
                <div key={event.id} className="mb-2 rounded-[20px] px-3 py-2.5 shadow-[inset_3px_3px_8px_#d6deeb,inset_-3px_-3px_8px_#fff] last:mb-0">
                  <div className="flex items-start gap-2">
                    <button type="button" aria-expanded={open} className="flex min-w-0 flex-1 items-start gap-3 text-left" onClick={() => setOpenDetail((current) => current === event.id ? null : event.id)}>
                      <span className={cn('mt-1 w-1 self-stretch rounded', event.type === 'birthday' ? 'bg-[#f59aa8]' : 'bg-[#4cd1d4]')} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-gray-800">{event.type === 'birthday' ? `Aniversário de ${event.personName}` : event.title}</span>
                        {open ? (
                          <span className="mt-1 block space-y-0.5 text-xs leading-5 text-[#8a97ad]">
                            {event.category ? <span className="block">{event.category}</span> : null}
                            {event.time ? <span className="block">{event.time}</span> : null}
                            {event.place ? <span className="block">{event.place}</span> : null}
                            {event.owner ? <span className="block">Responsável: {event.owner}</span> : null}
                            {event.participants?.length ? <span className="block">Participantes: {event.participants.join(', ')}</span> : null}
                            {event.description ? <span className="block">{event.description}</span> : null}
                          </span>
                        ) : <span className="block truncate text-xs text-[#8a97ad]">{event.type === 'birthday' ? 'Aniversário' : [event.time, event.place].filter(Boolean).join(' · ')}</span>}
                      </span>
                    </button>
                    {event.type !== 'birthday' && canEditSaved(event.id) ? (
                      <span className="flex shrink-0 gap-1.5 pt-0.5">
                        <button type="button" aria-label="Editar evento" onClick={() => openEditorFor(event.id)} className="grid h-8 w-8 place-items-center rounded-[11px] bg-white text-[#4a4560] shadow-[3px_3px_7px_#d6deeb,-3px_-3px_7px_#fff,0_0_0_1px_#e8e4f4] hover:bg-[#f6f3ff] hover:text-[#4f33b8]"><Pencil className="h-3.5 w-3.5" /></button>
                        <button type="button" aria-label="Excluir evento" onClick={() => removeSaved(event.id)} className="grid h-8 w-8 place-items-center rounded-[11px] bg-white text-[#4a4560] shadow-[3px_3px_7px_#d6deeb,-3px_-3px_7px_#fff,0_0_0_1px_#e8e4f4] hover:bg-[#fff5f6] hover:text-[#D6334B]"><Trash2 className="h-3.5 w-3.5" /></button>
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
        {hoverDay && pinnedDay == null && eventsOn(hoverDay.day).length > 0 ? (
          <div className="cal-pop pointer-events-none fixed z-20 w-[272px] rounded-[26px] bg-white p-[18px] shadow-[14px_14px_30px_#d6deeb,-8px_-8px_22px_#fff]" style={{ top: hoverDay.top, left: hoverDay.left }}>
            <p className="font-[family-name:var(--ds-font)] text-[19px] font-bold tracking-tight text-gray-800">{hoverDay.day} de {currentDate.toLocaleDateString('pt-BR', { month: 'long' })}</p>
            <p className="mb-3 text-xs text-[#8a97ad]">{weekNames[new Date(year, month, hoverDay.day).getDay()]} · {eventsOn(hoverDay.day).length} {eventsOn(hoverDay.day).length > 1 ? 'eventos' : 'evento'}</p>
            {eventsOn(hoverDay.day).map((event) => (
              <div key={event.id} className="mb-2 flex items-center gap-3 rounded-[20px] px-3 py-2.5 shadow-[inset_3px_3px_8px_#d6deeb,inset_-3px_-3px_8px_#fff] last:mb-0">
                <span className={cn('w-1 self-stretch rounded', event.type === 'birthday' ? 'bg-[#f59aa8]' : 'bg-[#4cd1d4]')} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-gray-800">{event.type === 'birthday' ? event.personName : event.title}</span>
                  <span className="block truncate text-xs text-[#8a97ad]">{event.type === 'birthday' ? 'Aniversário' : [event.time, event.place].filter(Boolean).join(' · ')}</span>
                </span>
              </div>
            ))}
          </div>
        ) : null}
        </>}
        <EventDialog
          open={editorOpen}
          event={editingEvent}
          initialType={createType}
          birthDates={Object.fromEntries(Object.entries(institution.people).map(([id, person]) => [id, person.birthDate ?? savedEvents.find((event) => event.type === 'aniversario' && event.personId === id)?.date]))}
          onOpenChange={setEditorOpen}
        />
      </div>
    );
  }

  return (
    <section id="calendario" className={cn(page || compact || embedded ? 'scroll-mt-20 shrink-0 overflow-hidden rounded-2xl border bg-card' : 'min-h-screen bg-transparent', theme !== 'padrao' && `calendar-skin-${theme}`)} style={skinStyle(theme, institution.hasWallpaper, institution.settings.calendar.wallpaperVersion)}>
      {embedded || compact || page ? null : <Header />}
      <div className={cn('flex', compact || page ? '' : embedded ? 'min-h-[640px]' : 'min-h-[calc(100vh-4rem)]')}>
        {compact || page ? null : <aside id="aniversarios" className={cn('hidden shrink-0 scroll-mt-20 flex-col overflow-hidden border-r bg-sidebar text-sidebar-foreground transition-[width] duration-200 ease-out lg:flex', leftOpen ? 'w-60' : 'w-10')}>
          <button type="button" aria-label={leftOpen ? 'Recolher painel esquerdo' : 'Expandir painel esquerdo'} onClick={(event) => { event.stopPropagation(); setLeftOpen((open) => !open); }} className="m-2 flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground">
            <ChevronLeft className={cn('h-4 w-4 transition-transform', !leftOpen && 'rotate-180')} />
            {leftOpen ? <span>Aniversariantes</span> : null}
          </button>
          {leftOpen ? (
            <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-3 pb-4">
              <div>
                <p className="mb-1 px-1 text-xs font-medium text-muted-foreground">Hoje</p>
                {todayBirthdays.length === 0 ? <p className="px-3 py-2 text-sm text-muted-foreground">Nenhum aniversário hoje.</p> : todayBirthdays.map((person) => (
                  <button key={person.id} type="button" onClick={(event) => { event.stopPropagation(); openEvent(person, event.currentTarget); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-muted/60">
                    <img src={person.avatar} alt="" className="h-9 w-9 rounded-full bg-muted object-cover" />
                    <span>
                      <span className="block text-sm font-medium">{person.personName?.split(' ')[0]}</span>
                      <span className="block text-xs text-muted-foreground">Aniversário hoje</span>
                    </span>
                  </button>
                ))}
              </div>
              <div>
                <p className="mb-1 px-1 text-xs font-medium text-muted-foreground">Próximos</p>
                {upcomingBirthdays.map((person) => (
                  <button key={person.id} type="button" onClick={(event) => { event.stopPropagation(); openEvent(person, event.currentTarget); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-muted/60">
                    <img src={person.avatar} alt="" className="h-9 w-9 rounded-full bg-muted object-cover" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{person.personName?.split(' ')[0]}</span>
                      <span className="block text-xs text-muted-foreground">{person.date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </aside>}

        <main className={cn('min-w-0 flex-1', compact ? 'px-3 py-3' : 'px-4 py-6 sm:px-6')}>
          <div className={cn('flex items-center justify-between gap-2', compact ? 'mb-2' : 'mb-4')}>
            <h2 className={cn('font-semibold', compact ? 'text-sm' : 'text-xl')}>{monthLabel}</h2>
            <div className="flex items-center gap-2">
              {compact ? null : (
                <button type="button" onClick={() => { setEditingEvent(null); setEditorOpen(true); }} className="inline-flex h-9 items-center gap-1 rounded-[11px] bg-[#6644e0] px-3 text-sm font-semibold text-white shadow-[0_8px_18px_-8px_rgba(102,68,224,0.8)] hover:bg-[#4f33b8]">
                  <Plus className="h-4 w-4" />
                  Novo evento
                </button>
              )}
              <button type="button" onClick={() => shiftMonth(-1)} aria-label="Mês anterior" className="grid h-9 w-9 place-items-center rounded-[11px] bg-[#6644e0] text-white shadow-[0_8px_18px_-8px_rgba(102,68,224,0.8)] hover:bg-[#4f33b8]"><ChevronLeft className="h-4 w-4" /></button>
              <button type="button" onClick={() => { setCurrentDate(new Date()); setSelectedDay(new Date().getDate()); }} className="inline-flex h-9 items-center rounded-[11px] bg-[#6644e0] px-3 text-sm font-semibold text-white shadow-[0_8px_18px_-8px_rgba(102,68,224,0.8)] hover:bg-[#4f33b8]">Hoje</button>
              <button type="button" onClick={() => shiftMonth(1)} aria-label="Próximo mês" className="grid h-9 w-9 place-items-center rounded-[11px] bg-[#6644e0] text-white shadow-[0_8px_18px_-8px_rgba(102,68,224,0.8)] hover:bg-[#4f33b8]"><ChevronRight className="h-4 w-4" /></button>
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border bg-card/80">
            <div className="grid grid-cols-7">
            {weekdays.map((day) => (
              <div key={day} className={cn('border-r border-b bg-muted/40 text-center font-medium text-muted-foreground last:border-r-0', compact ? 'px-0 py-1 text-[10px]' : 'p-2 text-sm')}>{compact ? day.charAt(0) : day}</div>
            ))}
            </div>
            <div className="grid grid-cols-7">
            {Array.from({ length: firstWeekday }, (_, index) => (
              <div key={`empty-${index}`} className="aspect-square w-full self-start border-r border-b bg-muted/20" />
            ))}
            {Array.from({ length: daysInMonth }, (_, index) => {
              const day = index + 1;
              const dayEvents = eventsOn(day);
              const visibleCount = compact ? 1 : 2;
              const isCurrent = today.getFullYear() === currentDate.getFullYear() && today.getMonth() === currentDate.getMonth() && today.getDate() === day;
              return (
                <div key={day} className="relative aspect-square w-full self-start border-r border-b bg-transparent" onClick={(event) => { event.stopPropagation(); setSelectedDay(day); setActive(null); setPile(null); }}>
                  <div className={cn('absolute inset-0 overflow-hidden hover:bg-muted/30', compact ? 'p-0.5' : 'p-1.5')}>
                  <div className={cn('flex items-center justify-center font-medium', compact ? 'mb-0.5 h-4 w-4 text-[10px]' : 'mb-1 h-6 w-6 text-sm', isCurrent && 'rounded-full bg-primary text-primary-foreground', selectedDay === day && !isCurrent && 'rounded-full bg-muted')}>
                    {day}
                  </div>
                  <div className={cn(compact ? 'flex flex-wrap justify-center gap-0.5' : 'space-y-1')}>
                    {dayEvents.slice(0, visibleCount).map((event) => {
                      const firstName = event.personName?.split(' ')[0];
                      const label = event.type !== 'birthday'
                        ? event.title
                        : display === 'name'
                          ? `Aniversário de ${firstName}`
                          : display === 'both'
                            ? firstName
                            : '';
                      return (
                        <button key={event.id} type="button" aria-label={event.title} title={event.title} onClick={(click) => { click.stopPropagation(); setSelectedDay(day); setPile(null); openEvent(event, click.currentTarget); }} className={cn('flex items-center gap-1 truncate rounded-md text-left text-[11px] ring-1 ring-inset ring-current/10', compact ? 'justify-center' : 'w-full px-1 py-0.5', eventTone(event))}>
                          {event.type === 'birthday' && display !== 'name' ? <img src={event.avatar} alt="" className={cn('shrink-0 rounded-full bg-background', compact ? 'h-4 w-4' : 'h-5 w-5')} /> : <span className="text-[10px]">●</span>}
                          {compact || !label ? null : <span className="truncate">{label}</span>}
                        </button>
                      );
                    })}
                    {dayEvents.length > visibleCount ? (
                      <button type="button" className="text-[11px] text-muted-foreground" onClick={(click) => { click.stopPropagation(); const rect = click.currentTarget.getBoundingClientRect(); setActive(null); setPile({ events: dayEvents, top: Math.min(rect.bottom + 8, window.innerHeight - 280), left: Math.max(16, Math.min(rect.left, window.innerWidth - 320)) }); }}>+{dayEvents.length - visibleCount}</button>
                    ) : null}
                  </div>
                  </div>
                </div>
              );
            })}
            </div>
          </div>
        </main>

        {compact || page ? null : <aside className={cn('hidden shrink-0 flex-col overflow-hidden border-l bg-sidebar text-sidebar-foreground transition-[width] duration-200 ease-out lg:flex', rightOpen ? 'w-60' : 'w-10')}>
          <button type="button" aria-label={rightOpen ? 'Recolher painel direito' : 'Expandir painel direito'} onClick={(event) => { event.stopPropagation(); setRightOpen((open) => !open); }} className="m-2 flex items-center justify-end gap-2 rounded-lg px-2 py-2 text-sm font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground">
            {rightOpen ? <span>Agenda</span> : null}
            <ChevronRight className={cn('h-4 w-4 transition-transform', !rightOpen && 'rotate-180')} />
          </button>
          {rightOpen ? (
            <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-3 pb-4" onClick={(event) => event.stopPropagation()}>
              <div>
                <p className="mb-1 px-1 text-xs font-medium text-muted-foreground">Categorias</p>
                <div className="flex flex-col">
                  {categories.map((item) => (
                    <button key={item} type="button" onClick={() => setCategory(item)} className={cn('rounded-lg px-3 py-2 text-left text-sm font-medium', category === item ? 'bg-primary/10 text-primary shadow-sm' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground')}>
                      {item === 'all' ? 'Todas' : item}
                    </button>
                  ))}
                </div>
              </div>
              <fieldset>
                <legend className="mb-1 px-1 text-xs font-medium text-muted-foreground">Exibição dos aniversários</legend>
                {([['name', 'Nome'], ['photo', 'Foto'], ['both', 'Foto + nome']] as const).map(([value, label]) => (
                  <label key={value} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground">
                    <input type="radio" name="aniversario" checked={display === value} onChange={() => setDisplay(value)} />
                    {label}
                  </label>
                ))}
              </fieldset>
              <div>
                <p className="mb-1 px-1 text-xs font-medium text-muted-foreground">Próximos eventos</p>
                {upcoming.length === 0 ? <p className="px-3 py-2 text-sm text-muted-foreground">Nenhum evento próximo.</p> : upcoming.map((event) => (
                  <button key={event.id} type="button" onClick={(click) => openEvent(event, click.currentTarget)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground">
                    {event.type === 'anniversary' ? <Cake className="h-4 w-4" /> : <Calendar className="h-4 w-4" />}
                    <span className="truncate">{event.title}</span>
                  </button>
                ))}
              </div>
              <div>
                <p className="mb-1 px-1 text-xs font-medium text-muted-foreground">{selectedDay ? `Dia ${selectedDay}` : 'Dia selecionado'}</p>
                {selectedEvents.length === 0 ? <p className="px-3 py-2 text-sm text-muted-foreground">Nenhum evento neste dia.</p> : selectedEvents.map((event) => (
                  <button key={event.id} type="button" onClick={(click) => openEvent(event, click.currentTarget)} className="block w-full truncate rounded-lg px-3 py-2 text-left text-sm font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground">
                    {event.type === 'birthday' ? `Aniversário de ${event.personName?.split(' ')[0]}` : event.title}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </aside>}
      </div>

      {pile ? (
        <div ref={dialogRef} role="dialog" aria-label="Eventos do dia" className="fixed z-50 w-72 rounded-xl border bg-card p-4 text-sm shadow-lg" style={{ top: pile.top, left: pile.left }} onClick={(event) => event.stopPropagation()}>
          <button type="button" aria-label="Fechar" className="absolute top-2 right-2 rounded-md p-1 text-muted-foreground hover:bg-muted/60 hover:text-foreground" onClick={() => setPile(null)}>
            <X className="h-4 w-4" />
          </button>
          <p className="pr-6 text-xs font-medium text-primary">Neste dia</p>
          <div className="mt-2 space-y-1">
            {pile.events.map((event) => (
              <button key={event.id} type="button" className="block w-full truncate rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted/60" onClick={(click) => { setPile(null); openEvent(event, click.currentTarget); }}>{event.type === 'birthday' ? `Aniversário de ${event.personName?.split(' ')[0]}` : event.title}</button>
            ))}
          </div>
        </div>
      ) : null}
      {active ? (
        <div ref={dialogRef} role="dialog" aria-label={active.event.title} className="fixed z-50 w-72 rounded-xl border bg-card p-4 text-sm shadow-lg" style={{ top: active.top, left: active.left }} onClick={(event) => event.stopPropagation()}>
          <button type="button" aria-label="Fechar" className="absolute top-2 right-2 rounded-md p-1 text-muted-foreground hover:bg-muted/60 hover:text-foreground" onClick={() => setActive(null)}>
            <X className="h-4 w-4" />
          </button>
          <p className="pr-6 text-xs font-medium text-primary">{active.event.category ?? 'Evento'}</p>
          <h2 className="mt-1 text-base font-semibold">{active.event.type === 'birthday' ? `Aniversário de ${active.event.personName}` : active.event.title}</h2>
          {active.event.type === 'birthday' && active.event.avatar ? <img src={active.event.avatar} alt="" className="mt-3 h-12 w-12 rounded-full bg-muted" /> : null}
          <dl className="mt-3 space-y-1 text-muted-foreground">
            <div><dt className="inline">Data: </dt><dd className="inline text-foreground">{active.event.date.toLocaleDateString('pt-BR')}</dd></div>
            {active.event.time ? <div><dt className="inline">Horário: </dt><dd className="inline text-foreground">{active.event.time}</dd></div> : null}
            {active.event.place ? <div><dt className="inline">Local: </dt><dd className="inline text-foreground">{active.event.place}</dd></div> : null}
            {active.event.owner ? <div><dt className="inline">Responsável: </dt><dd className="inline text-foreground">{active.event.owner}</dd></div> : null}
            {active.event.participants?.length ? <div><dt className="inline">Participantes: </dt><dd className="inline text-foreground">{active.event.participants.join(', ')}</dd></div> : null}
          </dl>
          {active.event.description ? <p className="mt-3 leading-5">{active.event.description}</p> : null}
          {active.event.type !== 'birthday' && canEditSaved(active.event.id) ? (
            <div className="mt-3 flex gap-2">
              <button type="button" aria-label="Editar evento" onClick={() => openEditorFor(active.event.id)} className="grid h-9 w-9 place-items-center rounded-[11px] bg-white text-[#4a4560] shadow-[3px_3px_7px_#d6deeb,-3px_-3px_7px_#fff,0_0_0_1px_#e8e4f4] hover:bg-[#f6f3ff] hover:text-[#4f33b8]"><Pencil className="h-4 w-4" /></button>
              <button type="button" aria-label="Excluir evento" onClick={() => removeSaved(active.event.id)} className="grid h-9 w-9 place-items-center rounded-[11px] bg-white text-[#4a4560] shadow-[3px_3px_7px_#d6deeb,-3px_-3px_7px_#fff,0_0_0_1px_#e8e4f4] hover:bg-[#fff5f6] hover:text-[#D6334B]"><Trash2 className="h-4 w-4" /></button>
            </div>
          ) : null}
        </div>
      ) : null}
      <EventDialog
        open={editorOpen}
        event={editingEvent}
        birthDates={Object.fromEntries(Object.entries(institution.people).map(([id, person]) => [id, person.birthDate ?? savedEvents.find((event) => event.type === 'aniversario' && event.personId === id)?.date]))}
        onOpenChange={setEditorOpen}
      />
    </section>
  );
};
