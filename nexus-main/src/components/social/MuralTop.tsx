import { NotificationDropdown } from '@/components/NotificationDropdown';
import { MOODS } from '@/components/shell/TeamMood';
import { calendarEvents } from '@/data/mockData';
import { teamRoster } from '@/data/team';
import { useTeamDirectory } from '@/lib/useTeamDirectory';
import { CHANNEL_LABEL, STATUS_LABEL, canSeeActivity, hydrateActivities, loadActivityStore, missionChannels, type Activity } from '@/data/activities';
import { parseAgendaDate, readDeletedEvents, useAgendaEvents } from '@/lib/events';
import { saveMood, useInstitution } from '@/lib/institution';
import { actor, useLivePhoto } from '@/lib/session';
import { cn } from '@/lib/utils';
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent, type DragMoveEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, horizontalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Emoji } from '@/components/Emoji';
import { celebrationPersonId } from '@/lib/celebrations';
import { ChevronLeft, ChevronRight, Gift, Target, UserRound } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FC } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';

const ORDER_KEY = 'unica-avatar-order';
const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

type Person = { id: string; name: string; avatar: string };

function startOfWeek(date: Date) {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const monday = (copy.getDay() + 6) % 7;
  copy.setDate(copy.getDate() - monday);
  return copy;
}

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function inBirthdayWeek(month: number, day: number, date: Date) {
  const point = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  for (const year of [date.getFullYear() - 1, date.getFullYear(), date.getFullYear() + 1]) {
    const birthday = new Date(year, month, day);
    if (birthday.getMonth() !== month || birthday.getDate() !== day) continue;
    const start = startOfWeek(birthday);
    const end = new Date(start);
    end.setDate(start.getDate() + 7);
    if (point >= start.getTime() && point < end.getTime()) return true;
  }
  return false;
}

function readOrder() {
  try {
    const parsed = JSON.parse(localStorage.getItem(ORDER_KEY) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function giftIcon(className: string) {
  return <Gift className={className} strokeWidth={2} />;
}

const Face: FC<{ person: Person; self?: boolean; mood?: string; birthday?: boolean; picked?: boolean; onMood?: () => void }> = ({ person, self, mood, birthday, picked, onMood }) => {
  const portrait = (
    <span className="relative block aspect-square w-full">
      {birthday ? <span className={cn('unica-spin absolute rounded-full bg-[conic-gradient(#ec6fb0,#7c5cf5,#3b82f6,#22b8a0,#ec6fb0)]', picked ? '-inset-[5px]' : '-inset-[3px]')} /> : null}
      {picked && !birthday ? <span className="absolute -inset-[3px] rounded-full bg-[#6644e0]" /> : null}
      {person.avatar ? <img src={person.avatar} alt="" className="relative z-[1] h-full w-full rounded-full border-[3px] border-white bg-[#ece6ff] object-cover shadow-[4px_4px_10px_#d8d2ee,-3px_-3px_8px_#fff] transition-transform duration-200 hover:scale-[1.07]" /> : <span className="relative z-[1] grid h-full w-full place-items-center rounded-full border-[3px] border-white bg-[#ece6ff] text-[#8a85a0] shadow-[4px_4px_10px_#d8d2ee,-3px_-3px_8px_#fff]"><UserRound className="h-5 w-5" /></span>}
      {mood ? (
        <span className="absolute bottom-0 left-0 z-[3] grid h-7 w-7 place-items-center rounded-full bg-white ring-2 ring-white" aria-hidden="true"><Emoji emoji={mood} className="h-4 w-4" /></span>
      ) : null}
      {self ? (
        <span className="absolute right-[-6px] bottom-[-4px] z-[3] grid h-8 w-8 place-items-center rounded-full border-[3px] border-white bg-[#6644e0] text-white shadow-[0_6px_12px_-4px_rgba(102,68,224,0.7)]">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
        </span>
      ) : null}
      {birthday ? (
        <span className="unica-bob absolute -top-3.5 left-1/2 z-[3] grid h-[30px] w-[30px] place-items-center rounded-full bg-white text-[#6644e0] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff,0_0_0_1px_#e8e4f4]">
          {giftIcon('h-4 w-4')}
        </span>
      ) : null}
    </span>
  );
  if (!self) return portrait;
  return (
    <button type="button" aria-label="Adicionar humor" onClick={onMood} className="block w-full border-0 bg-transparent p-0 leading-none">
      {portrait}
    </button>
  );
};

const SortableFace: FC<{ person: Person; mood?: string; birthday?: boolean; picked?: boolean; onPick?: () => void; onEnter?: (element: HTMLElement) => void; onLeave?: () => void }> = ({ person, mood, birthday, picked, onPick, onEnter, onLeave }) => {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: person.id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, width: 'calc((100% - 6rem) / 13)', flex: '0 0 auto' }}
      data-face={person.id}
      className="min-w-0 cursor-grab active:cursor-grabbing"
      onMouseEnter={(event) => onEnter?.(event.currentTarget)}
      onMouseLeave={() => onLeave?.()}
      onFocus={(event) => onEnter?.(event.currentTarget)}
      onBlur={() => onLeave?.()}
      onClick={onPick}
      {...attributes}
      {...listeners}
    >
      <Face person={person} mood={mood} birthday={birthday} picked={picked} />
    </div>
  );
};

export const MuralTop: FC = () => {
  useLivePhoto();
  const user = actor();
  const { moods } = useInstitution();
  const agenda = useAgendaEvents();
  const [activityTick, setActivityTick] = useState(0);
  useEffect(() => {
    const refresh = () => { void hydrateActivities().then(() => setActivityTick((value) => value + 1)); };
    refresh();
    window.addEventListener('unica-activities', refresh);
    return () => window.removeEventListener('unica-activities', refresh);
  }, []);
  const [cursor, setCursor] = useState(() => startOfWeek(new Date()));
  const [selected, setSelected] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  });
  const [tip, setTip] = useState<number | null>(null);
  const [activeFace, setActiveFace] = useState<string | null>(null);
  const [card, setCard] = useState<{ person: Person; label: string; today: boolean; left: number; top: number; axis: number; birthday: boolean } | null>(null);
  const hideCard = useRef<number | null>(null);
  const [moodOpen, setMoodOpen] = useState(false);
  const [order, setOrder] = useState<string[]>(readOrder);
  const [avatarEdges, setAvatarEdges] = useState({ left: false, right: false });
  const stripRef = useRef<HTMLDivElement>(null);
  const draggingFace = useRef(false);
  const pointer = useRef({ x: 0, y: 0 });
  const directory = useTeamDirectory();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const days = useMemo(() => Array.from({ length: 7 }, (_, index) => {
    const date = new Date(cursor);
    date.setDate(cursor.getDate() + index);
    return date;
  }), [cursor]);

  const events = useMemo(() => {
    const saved = agenda.map((event) => ({
      id: event.id,
      title: event.title,
      date: event.type === 'aniversario' ? nextOccurrenceDate(event.date) : parseAgendaDate(event.date),
      time: event.startTime,
    }));
    const deleted = new Set(readDeletedEvents());
    const seeded = calendarEvents
      .filter((event) => event.type !== 'birthday' && !deleted.has(event.id))
      .map((event) => ({ id: event.id, title: event.title, date: event.date, time: event.time }));
    return [...saved, ...seeded];
  }, [agenda]);

  const birthdays = useMemo(() => {
    const map = new Map<string, { label: string; month: number; day: number }>();
    for (const event of calendarEvents) {
      if (event.type !== 'birthday' || !event.personName) continue;
      map.set(event.personName.toLowerCase(), {
        label: event.date.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' }),
        month: event.date.getMonth(),
        day: event.date.getDate(),
      });
    }
    for (const event of agenda) {
      if (event.type !== 'aniversario' || !event.personName) continue;
      const date = parseAgendaDate(event.date);
      map.set(event.personName.toLowerCase(), {
        label: date.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' }),
        month: date.getMonth(),
        day: date.getDate(),
      });
    }
    return map;
  }, [agenda]);

  const people = useMemo(() => {
    const seeds = new Set(teamRoster.map((person) => person.id));
    const roster: Person[] = directory.filter((person) => !seeds.has(person.id)).map((person) => ({ id: person.id, name: person.name, avatar: person.avatar }));
    const others = roster.filter((person) => person.name !== user.name && person.id !== user.id);
    const ranked = [...others].sort((a, b) => {
      const ai = order.indexOf(a.id);
      const bi = order.indexOf(b.id);
      return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
    });
    return ranked;
  }, [directory, order, user.id, user.name]);

  const missionItems = loadActivityStore().activities.filter((activity) => activity.status !== 'done' && canSeeActivity(activity));
  void activityTick;
  const missions = missionItems.length;
  const monthLabel = days[3].toLocaleDateString('pt-BR', { month: 'long' });
  const mine = moods[user.id];

  useEffect(() => {
    localStorage.setItem(ORDER_KEY, JSON.stringify(people.map((person) => person.id)));
  }, [people]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setCard(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const node = stripRef.current;
    if (!node) return;
    syncAvatarEdges();
    const observer = new ResizeObserver(syncAvatarEdges);
    observer.observe(node);
    node.addEventListener('scroll', syncAvatarEdges, { passive: true });
    return () => {
      observer.disconnect();
      node.removeEventListener('scroll', syncAvatarEdges);
    };
  }, [people.length]);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const node = stripRef.current;
      if (!draggingFace.current || !node) return;
      const rect = node.getBoundingClientRect();
      const x = pointer.current.x;
      const edge = 48;
      if (x < rect.left + edge) node.scrollLeft -= 12;
      else if (x > rect.right - edge) node.scrollLeft += 12;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  function syncAvatarEdges() {
    const node = stripRef.current;
    if (!node) return;
    setAvatarEdges({
      left: node.scrollLeft > 2,
      right: node.scrollLeft + node.clientWidth < node.scrollWidth - 2,
    });
  }

  function scrollFaces(direction: -1 | 1) {
    const node = stripRef.current;
    if (!node) return;
    const slot = node.clientWidth / 13;
    node.scrollBy({ left: direction * slot * 4, behavior: 'smooth' });
  }

  function trackPointer(event: DragMoveEvent) {
    const initial = event.activatorEvent;
    if (initial instanceof MouseEvent) {
      pointer.current = { x: initial.clientX + event.delta.x, y: initial.clientY + event.delta.y };
      return;
    }
    const translated = event.active.rect.current.translated;
    if (!translated) return;
    pointer.current = { x: translated.left + translated.width / 2, y: translated.top + translated.height / 2 };
  }

  function closestFace(activeId: string) {
    const nodes = stripRef.current?.querySelectorAll('[data-face]') ?? [];
    let best = '';
    let bestDistance = Number.POSITIVE_INFINITY;
    nodes.forEach((node) => {
      const id = node.getAttribute('data-face') ?? '';
      if (!id || id === activeId) return;
      const rect = node.getBoundingClientRect();
      const dx = pointer.current.x - (rect.left + rect.width / 2);
      const dy = pointer.current.y - (rect.top + rect.height / 2);
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = id;
      }
    });
    return best;
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    const overId = closestFace(String(active.id)) || (over ? String(over.id) : '');
    if (!overId || active.id === overId) return;
    setOrder(() => {
      const ids = people.map((person) => person.id);
      const base = ids;
      const from = base.indexOf(String(active.id));
      const to = base.indexOf(overId);
      if (from < 0 || to < 0) return base;
      return arrayMove(base, from, to);
    });
  }

  function moodOf(person: Person) {
    return moods[person.id];
  }

  function birthdayOf(person: Person) {
    return birthdays.get(person.name.toLowerCase());
  }

  function celebrates(person: Person, date = selected) {
    const hit = birthdayOf(person);
    return Boolean(hit && inBirthdayWeek(hit.month, hit.day, date));
  }

  function dayHasBirthday(date: Date) {
    for (const hit of birthdays.values()) {
      if (hit.month === date.getMonth() && hit.day === date.getDate()) return true;
    }
    return false;
  }

  function showCard(person: Person, element: HTMLElement) {
    const hit = birthdayOf(person);
    const birthday = Boolean(hit && celebrates(person));
    if (hideCard.current) window.clearTimeout(hideCard.current);
    const rect = element.getBoundingClientRect();
    const width = birthday ? 272 : Math.min(240, Math.max(96, person.name.length * 8 + 28));
    const left = Math.max(12, Math.min(window.innerWidth - width - 12, rect.left + rect.width / 2 - width / 2));
    const now = new Date();
    setCard({
      person,
      label: hit?.label ?? '',
      today: Boolean(hit && hit.month === now.getMonth() && hit.day === now.getDate()),
      left,
      top: rect.bottom + (birthday ? 16 : 10),
      axis: rect.left + rect.width / 2 - left,
      birthday,
    });
  }

  function scheduleHide() {
    if (hideCard.current) window.clearTimeout(hideCard.current);
    hideCard.current = window.setTimeout(() => setCard(null), 160);
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col items-center">
        <p className="text-[13px] font-semibold capitalize text-[#6644e0]">{monthLabel}</p>
        <div className="mt-1 flex items-center gap-1">
          <NotificationDropdown compact />
          <button type="button" aria-label="Semana anterior" onClick={() => setCursor((value) => new Date(value.getFullYear(), value.getMonth(), value.getDate() - 7))} className="grid h-8 w-8 place-items-center rounded-full text-[#8A7C98] hover:bg-white">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="flex items-end gap-1.5">
              {days.map((date, index) => {
                const today = sameDay(date, new Date());
                const on = sameDay(date, selected);
                const dayEvents = events.filter((event) => sameDay(event.date, date));
                const birthday = dayHasBirthday(date);
                const open = tip === index;
                return (
                  <button
                    key={date.toISOString()}
                    type="button"
                    className="group relative flex w-12 flex-col items-center gap-1.5 rounded-2xl py-1.5"
                    onMouseEnter={() => dayEvents.length ? setTip(index) : undefined}
                    onMouseLeave={() => setTip((value) => value === index ? null : value)}
                    onClick={() => { setSelected(new Date(date.getFullYear(), date.getMonth(), date.getDate())); setCard(null); if (dayEvents.length) setTip((value) => value === index ? null : index); }}
                  >
                    <span className="text-[11px] font-semibold tracking-wide text-[#8a85a0]">{WEEKDAYS[date.getDay()]}</span>
                    <span className={cn('grid h-[34px] w-[34px] place-items-center rounded-full text-sm font-semibold transition-transform duration-200', on ? 'scale-110 bg-[#6644e0] text-white shadow-[0_8px_16px_-8px_rgba(102,68,224,0.9)]' : 'text-[#2c2745] group-hover:scale-110 group-hover:bg-[#f6f3ff]', !on && today && 'shadow-[0_0_0_1.5px_#d9ccff]')}>
                      {date.getDate()}
                    </span>
                    <span className={cn('absolute bottom-1 h-[5px] w-[5px] rounded-full', birthday ? 'bg-[#ec6fb0]' : dayEvents.length ? 'bg-[#DB2777]' : 'bg-transparent')} />
                    {open ? (
                      <span className="absolute top-12 z-30 w-44 rounded-xl bg-[#1F2937] px-3 py-2 text-left text-[12px] leading-5 text-white shadow-lg">
                        {dayEvents.map((event) => (
                          <span key={event.id} className="block">
                            <span className="font-semibold">{event.title}</span>
                            <span className="block text-white/75">{date.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })}{event.time ? ` · ${event.time}` : ''}</span>
                          </span>
                        ))}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          <button type="button" aria-label="Próxima semana" onClick={() => setCursor((value) => new Date(value.getFullYear(), value.getMonth(), value.getDate() + 7))} className="grid h-8 w-8 place-items-center rounded-full text-[#8A7C98] hover:bg-white">
            <ChevronRight className="h-4 w-4" />
          </button>
          <MissionMenu count={missions} items={missionItems} />
        </div>
      </div>

      <div className="relative">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          autoScroll={false}
          onDragStart={() => { draggingFace.current = true; }}
          onDragCancel={() => { draggingFace.current = false; }}
          onDragMove={(event) => { trackPointer(event); }}
          onDragEnd={(event) => { draggingFace.current = false; onDragEnd(event); }}
        >
          <div className="flex w-full items-center gap-3 overflow-visible px-1 pt-6 pb-3">
            <button type="button" aria-label="Perfis anteriores" disabled={!avatarEdges.left} onClick={() => scrollFaces(-1)} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[#8A7C98] hover:bg-white disabled:opacity-30">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="grid min-w-0 flex-1 items-center gap-2" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 13fr)' }}>
              <div
                onMouseEnter={(event) => showCard({ id: user.id, name: user.name, avatar: user.avatar }, event.currentTarget)}
                onMouseLeave={scheduleHide}
                onFocus={(event) => showCard({ id: user.id, name: user.name, avatar: user.avatar }, event.currentTarget)}
                onBlur={scheduleHide}
              >
                <Face person={{ id: user.id, name: user.name, avatar: user.avatar }} self mood={mine} birthday={celebrates({ id: user.id, name: user.name, avatar: user.avatar })} picked={activeFace === user.id} onMood={() => { setActiveFace(user.id); setMoodOpen((value) => !value); }} />
              </div>
              <div ref={stripRef} className="avatar-strip flex min-w-0 flex-nowrap gap-2 overflow-x-auto overflow-y-hidden">
                <SortableContext items={people.map((person) => person.id)} strategy={horizontalListSortingStrategy}>
                  {people.map((person) => (
                    <SortableFace
                      key={person.id}
                      person={person}
                      mood={moodOf(person)}
                      birthday={celebrates(person)}
                      picked={activeFace === person.id}
                      onPick={() => setActiveFace(person.id)}
                      onEnter={(element) => showCard(person, element)}
                      onLeave={scheduleHide}
                    />
                  ))}
                </SortableContext>
              </div>
            </div>
            <button type="button" aria-label="Próximos perfis" disabled={!avatarEdges.right} onClick={() => scrollFaces(1)} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[#8A7C98] hover:bg-white disabled:opacity-30">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </DndContext>
        {moodOpen ? (
          <div className="absolute top-16 left-0 z-30 w-44 rounded-2xl border border-gray-100 bg-white p-1 shadow-[0_8px_24px_rgba(15,23,42,0.08)]">
            {MOODS.map((mood) => (
              <button key={mood.id} type="button" className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-[13px] hover:bg-[#F6F4FC]" onClick={() => { void saveMood(mood.emoji).finally(() => setMoodOpen(false)); }}>
                <Emoji emoji={mood.emoji} className="h-5 w-5" />
                {mood.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {card ? createPortal(
        card.birthday ? (
        <div
          role="dialog"
          aria-label="Aniversariante"
          className="fixed z-[60] w-[272px] rounded-[22px] bg-white p-4 shadow-[14px_14px_30px_#d8d2ee,-8px_-8px_22px_#fff,0_0_0_1px_#e8e4f4]"
          style={{ left: card.left, top: card.top }}
          onMouseEnter={() => { if (hideCard.current) window.clearTimeout(hideCard.current); }}
          onMouseLeave={scheduleHide}
        >
          <span className="absolute -top-[7px] h-3.5 w-3.5 -translate-x-1/2 rotate-45 rounded-[3px] border-t border-l border-[#e8e4f4] bg-white" style={{ left: card.axis }} />
          <div className="flex items-center gap-3">
            {card.person.avatar ? <img src={card.person.avatar} alt="" className="h-11 w-11 shrink-0 rounded-full bg-[#ece6ff] object-cover shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff]" /> : <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#ece6ff] text-[#8a85a0] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff]"><UserRound className="h-5 w-5" /></span>}
            <div className="min-w-0">
              <b className="block truncate text-[14.5px]">{card.person.name}</b>
              <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-[3px] text-[11px] font-bold text-[#c2377e] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff]">{giftIcon('h-3 w-3')}Aniversariante</span>
            </div>
          </div>
          <div className="my-3.5 flex items-center gap-2.5 rounded-[14px] bg-[#f6f5fa] px-3 py-2.5 text-[13px] font-medium text-[#4a4560]">
            <svg className="shrink-0 text-[#7c5cf5]" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M8 3v4M16 3v4M3 10h18" /></svg>
            <b className="font-bold text-[#1f1b2e]">{card.label}</b>
            {card.today ? <span className="ml-auto rounded-full bg-[#6644e0] px-[9px] py-0.5 text-[10.5px] font-bold text-white">Hoje</span> : null}
          </div>
          <Link to={`/calendar?tipo=aniversarios&pessoa=${encodeURIComponent(celebrationPersonId(card.person.name))}`} className="flex items-center justify-center gap-2 rounded-[11px] bg-[#6644e0] px-3.5 py-[11px] text-[13.5px] font-semibold text-white shadow-[0_8px_18px_-8px_rgba(102,68,224,0.8)] hover:bg-[#4f33b8]">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h16v-6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2zM12 12V8M12 4v1M4 16c2 2 4-2 8 0s6-2 8 0" /></svg>
            Fazer cartão de aniversário
          </Link>
        </div>
        ) : (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-[60] max-w-[240px] truncate rounded-full bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[#1f1b2e] shadow-[8px_8px_18px_#d8d2ee,-6px_-6px_14px_#fff,0_0_0_1px_#e8e4f4]"
          style={{ left: card.left, top: card.top }}
        >
          {card.person.name}
        </div>
        ),
        document.body,
      ) : null}
    </section>
  );
};

function missionWhen(activity: Activity) {
  if (!activity.dueDate) return '';
  const [year, month, day] = activity.dueDate.split('-').map(Number);
  if (!year || !month || !day) return '';
  return new Date(year, month - 1, day).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });
}

const MissionMenu: FC<{ count: number; items: Activity[] }> = ({ count, items }) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <button type="button" aria-label="Missões ativas" className="relative grid h-8 w-8 place-items-center rounded-full text-[#6B33F6] hover:bg-white">
        <Target className="h-4 w-4" />
        {count > 0 ? <span className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-[#DB2777] px-1 text-[10px] font-semibold text-white">{count}</span> : null}
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-80 overflow-hidden rounded-2xl border border-gray-100 p-0 shadow-[0_8px_24px_rgba(15,23,42,0.08)]">
      <div className="border-b border-gray-100 px-4 py-3">
        <p className="text-base font-semibold text-gray-800">Missões ativas</p>
        <p className="mt-0.5 text-sm text-gray-500">{count === 0 ? 'Nenhuma missão no momento.' : `${count} em aberto`}</p>
      </div>
      <div className="max-h-72 overflow-y-auto">
        {items.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-gray-500">Você está em dia.</p>
        ) : items.map((item) => {
          const channels = missionChannels(item).map((channel) => CHANNEL_LABEL[channel]).join(', ');
          const when = missionWhen(item);
          return (
            <div key={item.id} className="border-b border-gray-100 px-4 py-3 last:border-0">
              <p className="text-sm font-semibold leading-5 text-gray-800">{item.title}</p>
              <p className="mt-1 text-xs text-gray-500">{[channels || 'Missão', STATUS_LABEL[item.status], when].filter(Boolean).join(' · ')}</p>
            </div>
          );
        })}
      </div>
      <div className="border-t border-gray-100 p-3">
        <Link to="/projects" className="flex h-9 items-center justify-center rounded-xl text-sm font-semibold text-blue-600 hover:bg-blue-50">Ver atividades</Link>
      </div>
    </DropdownMenuContent>
  </DropdownMenu>
);

function nextOccurrenceDate(value: string) {
  const birth = parseAgendaDate(value);
  const start = new Date();
  const thisYear = new Date(start.getFullYear(), birth.getMonth(), birth.getDate());
  return thisYear >= new Date(start.getFullYear(), start.getMonth(), start.getDate()) ? thisYear : new Date(start.getFullYear() + 1, birth.getMonth(), birth.getDate());
}
