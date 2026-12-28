import { PodiumPreview } from '@/components/recognition/PodiumStage';
import { foldTeam } from '@/lib/teamDirectory';
import { refreshTeam, useTeamDirectory } from '@/lib/useTeamDirectory';
import { cn } from '@/lib/utils';
import { Calendar, ChevronDown, Eye, Mail, MessageCircle, Phone, Search, Send, Trophy, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FC } from 'react';
import { createPortal } from 'react-dom';

const CHANNELS = [
  { id: 'Ligação' as const, Icon: Phone },
  { id: 'Chat' as const, Icon: MessageCircle },
  { id: 'E-mail' as const, Icon: Mail },
];
const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

function currentPeriod() {
  const now = new Date();
  return { month: now.getMonth() + 1, year: now.getFullYear() };
}

function periodKeyOf(month: number, year: number) {
  return `${year}-${String(month).padStart(2, '0')}`;
}

function yearChoices() {
  const start = Math.max(2025, currentPeriod().year - 1);
  return Array.from({ length: 5 }, (_, index) => start + index);
}

type Channel = (typeof CHANNELS)[number]['id'];
type Pick = { id: string; name: string } | null;

const field = 'h-12 w-full rounded-2xl border border-transparent bg-[#F4F3F8] px-4 text-[15px] text-[#241B33] outline-none focus:border-[#4600F3] focus:bg-white';
const lift = 'transition duration-200 hover:-translate-y-0.5 active:scale-[0.98] motion-reduce:transition-none motion-reduce:hover:translate-y-0';

export const ManualPodiumDialog: FC<{
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onSave: (payload: { title: string; channel: Channel; periodKey: string; places: { userId: string; description: string }[] }) => Promise<void>;
}> = ({ open, busy, onClose, onSave }) => {
  const roster = useTeamDirectory();
  const [title, setTitle] = useState('');
  const [month, setMonth] = useState(() => currentPeriod().month);
  const [year, setYear] = useState(() => currentPeriod().year);
  const [monthOpen, setMonthOpen] = useState(false);
  const [yearOpen, setYearOpen] = useState(false);
  const [channel, setChannel] = useState<Channel>('Ligação');
  const [picks, setPicks] = useState<Pick[]>([null, null, null]);
  const [queries, setQueries] = useState(['', '', '']);
  const [notes, setNotes] = useState(['', '', '']);
  const [openSlot, setOpenSlot] = useState<number | null>(null);
  const [hint, setHint] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const monthBtn = useRef<HTMLButtonElement>(null);
  const yearBtn = useRef<HTMLButtonElement>(null);
  const picksRef = useRef(picks);
  const [listBox, setListBox] = useState<{ top: number; left: number; width: number } | null>(null);
  picksRef.current = picks;

  useEffect(() => {
    if (!open) return;
    const period = currentPeriod();
    setTitle('');
    setMonth(period.month);
    setYear(period.year);
    setMonthOpen(false);
    setYearOpen(false);
    setChannel('Ligação');
    setPicks([null, null, null]);
    setQueries(['', '', '']);
    setNotes(['', '', '']);
    setOpenSlot(null);
    setHint(null);
    setError('');
    setPreview(false);
    void refreshTeam();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setPicks((current) => current.map((pick) => {
      if (!pick) return pick;
      const person = roster.find((item) => item.id === pick.id);
      return person ? { id: person.id, name: person.name } : pick;
    }));
  }, [open, roster]);

  useLayoutEffect(() => {
    if (!open || (!monthOpen && !yearOpen)) {
      setListBox(null);
      return;
    }
    const place = () => {
      const trigger = monthOpen ? monthBtn.current : yearBtn.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const height = monthOpen ? 230 : 5 * 44 + 16;
      const below = rect.bottom + 8;
      const top = below + height > window.innerHeight - 8 ? Math.max(8, rect.top - 8 - height) : below;
      setListBox({ top, left: rect.left, width: rect.width });
    };
    place();
    const body = bodyRef.current;
    body?.addEventListener('scroll', place);
    window.addEventListener('resize', place);
    return () => {
      body?.removeEventListener('scroll', place);
      window.removeEventListener('resize', place);
    };
  }, [open, monthOpen, yearOpen]);

  const people = useMemo(() => roster
    .filter((person) => person.funcao === channel)
    .slice()
    .sort((left, right) => left.name.localeCompare(right.name, 'pt')), [roster, channel]);

  function options(slot: number) {
    const needle = foldTeam(queries[slot] ?? '');
    const used = new Set(picks.map((pick, index) => (index !== slot && pick ? pick.id : '')).filter(Boolean));
    return people.filter((person) => !used.has(person.id) && (!needle || foldTeam(person.name).includes(needle) || String(person.ramal ?? '').includes(queries[slot].trim())));
  }

  function choose(slot: number, id: string) {
    const person = people.find((item) => item.id === id);
    if (!person) return;
    setPicks((current) => current.map((pick, index) => (index === slot ? { id: person.id, name: person.name } : pick)));
    setQueries((current) => current.map((value, index) => (index === slot ? person.name : value)));
    setOpenSlot(null);
  }

  const ranking = picks.map((pick, index) => pick ? {
    place: index + 1,
    userId: pick.id,
    name: roster.find((person) => person.id === pick.id)?.name || pick.name,
    score: null,
    displayScore: '',
    detailsAvailable: true,
    description: notes[index].trim(),
  } : null).filter((row): row is NonNullable<typeof row> => Boolean(row));

  async function save() {
    if (!title.trim()) {
      setError('Informe o título do pódio.');
      return;
    }
    if (picks.some((pick) => !pick)) {
      setError('Escolha os colaboradores do 1º, 2º e 3º lugar.');
      return;
    }
    setError('');
    await onSave({
      title: title.trim(),
      channel,
      periodKey: periodKeyOf(month, year),
      places: picks.map((pick, index) => ({ userId: pick!.id, description: notes[index].trim() })),
    });
  }

  if (!open || typeof document === 'undefined') return null;

  return (
    <>
      {createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#1b163a66] p-4" onClick={onClose}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="podio-manual-titulo" className="flex max-h-[92vh] w-full max-w-[820px] flex-col overflow-hidden rounded-[28px] bg-white shadow-[0_30px_80px_rgba(27,22,58,0.33)]" onClick={(event) => event.stopPropagation()}>
        <div ref={bodyRef} className="min-h-0 flex-1 overflow-auto px-6 pt-5 pb-3">
          <div className="flex items-center justify-between gap-3">
            <h2 id="podio-manual-titulo" className="flex items-center gap-2 text-[20px] font-medium text-[#241B33]"><Trophy className="h-5 w-5 text-[#4600F3]" /> Novo pódio manual</h2>
            <button type="button" aria-label="Fechar" onClick={onClose} className={cn('grid h-8 w-8 place-items-center rounded-full text-[#8A7C98] hover:bg-[#F6F3FF] hover:text-[#4600F3]', lift)}><X className="h-4 w-4" /></button>
          </div>
          <p className="mt-5 text-[11.5px] font-semibold tracking-[0.07em] text-[#8A7C98] uppercase">Título</p>
          <input value={title} maxLength={60} placeholder="Título do pódio" onChange={(event) => setTitle(event.target.value)} className={cn('mt-2', field)} />
          <p className="mt-5 flex items-center gap-2 text-[11.5px] font-semibold tracking-[0.07em] text-[#8A7C98] uppercase"><Calendar className="h-3.5 w-3.5 text-[#4600F3]" /> Período</p>
          <div className="relative mt-2 grid grid-cols-2 gap-2 overflow-visible">
            <div className="relative">
              <button ref={monthBtn} type="button" aria-label="Mês do pódio" aria-haspopup="listbox" aria-expanded={monthOpen} onClick={() => { setMonthOpen((open) => !open); setYearOpen(false); setOpenSlot(null); }} className={cn(field, 'flex items-center justify-between text-left')}>
                <span>{MONTHS[month - 1]}</span>
                <ChevronDown className="h-4 w-4 text-[#8A7C98]" />
              </button>
            </div>
            <div className="relative">
              <button ref={yearBtn} type="button" aria-label="Ano do pódio" aria-haspopup="listbox" aria-expanded={yearOpen} onClick={() => { setYearOpen((open) => !open); setMonthOpen(false); setOpenSlot(null); }} className={cn(field, 'flex items-center justify-between text-left')}>
                <span>{year}</span>
                <ChevronDown className="h-4 w-4 text-[#8A7C98]" />
              </button>
            </div>
          </div>
          <p className="mt-5 text-[11.5px] font-semibold tracking-[0.07em] text-[#8A7C98] uppercase">Categoria</p>
          <div className="mt-2 flex gap-2">
            {CHANNELS.map((item) => {
              const on = channel === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    if (channel === item.id) return;
                    setChannel(item.id);
                    setPicks([null, null, null]);
                    setQueries(['', '', '']);
                    setOpenSlot(null);
                  }}
                  className={cn('inline-flex h-12 items-center justify-center gap-2 rounded-2xl border px-3 text-[14px] transition-[flex,background,color,box-shadow,transform] duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] hover:-translate-y-0.5 active:scale-[0.98]', on ? 'flex-[1.6] border-[#4600F3] bg-[#4600F3] font-semibold text-white shadow-[0_8px_18px_rgba(70,0,243,0.27)]' : 'flex-1 border-[#DDD4F5] bg-white text-[#241B33]')}
                >
                  <span className={cn('h-1.5 w-1.5 rounded-full', on ? 'bg-white' : 'bg-[#A78BFA]')} />
                  <item.Icon className="h-4 w-4" />
                  {item.id}
                </button>
              );
            })}
          </div>
          {[0, 1, 2].map((slot) => {
            const list = options(slot);
            return (
              <section key={slot} className="relative mt-4 overflow-visible rounded-[22px] border border-[#E5DDF8] px-4 pt-1 pb-4">
                <p className="mt-4 flex items-center gap-2 text-[11.5px] font-semibold tracking-[0.07em] text-[#8A7C98] uppercase">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-[#EDE7FE] text-[11px] text-[#4600F3] not-italic">{slot + 1}º</span>
                  {slot + 1}º lugar
                </p>
                <p className="mt-1 text-[11.5px] font-semibold tracking-[0.07em] text-[#8A7C98] uppercase">Colaborador</p>
                <div className="relative z-[1] mt-2 overflow-visible">
                  <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#8A7C98]" />
                  <input
                    value={queries[slot]}
                    placeholder="Buscar pessoa..."
                    autoComplete="off"
                    onFocus={(event) => { event.currentTarget.select(); setMonthOpen(false); setYearOpen(false); setOpenSlot(slot); void refreshTeam(); }}
                    onClick={() => { setMonthOpen(false); setYearOpen(false); setOpenSlot(slot); void refreshTeam(); }}
                    onChange={(event) => {
                      const value = event.target.value;
                      setQueries((current) => current.map((item, index) => (index === slot ? value : item)));
                      setPicks((current) => current.map((pick, index) => (index === slot ? null : pick)));
                      setOpenSlot(slot);
                    }}
                    onBlur={(event) => {
                      const input = event.currentTarget;
                      window.setTimeout(() => {
                        if (document.activeElement === input) return;
                        setOpenSlot((current) => (current === slot ? null : current));
                        const chosen = picksRef.current[slot];
                        setQueries((current) => current.map((value, index) => (index === slot ? (chosen ? (roster.find((person) => person.id === chosen.id)?.name || chosen.name) : '') : value)));
                      }, 120);
                    }}
                    className={cn(field, 'pl-11')}
                  />
                  {openSlot === slot ? (
                    <div className="absolute top-[calc(100%+8px)] right-0 left-0 z-10 max-h-[230px] overflow-auto rounded-[22px] bg-white p-2 shadow-[0_14px_40px_rgba(70,0,243,0.19)]">
                      {list.length ? list.map((person) => (
                        <button
                          key={person.id}
                          type="button"
                          onMouseDown={(event) => { event.preventDefault(); choose(slot, person.id); }}
                          className={cn('flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-[15px] hover:bg-[#F8F6FF] hover:shadow-[0_6px_20px_rgba(70,0,243,0.15)]', lift)}
                        >
                          <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-[#EDE7FE] text-[12px] font-medium text-[#4600F3]">{person.name.split(' ').slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</span>
                          <span className="min-w-0 flex-1 truncate">{person.name}</span>
                          <small className="text-[13px] text-[#8A7C98]">{person.funcao}</small>
                        </button>
                      )) : <p className="px-3 py-2 text-[14px] text-[#8A7C98]">Nenhum colaborador de {channel} encontrado</p>}
                    </div>
                  ) : null}
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <p className="text-[11.5px] font-semibold tracking-[0.07em] text-[#8A7C98] uppercase">Descrição</p>
                  <button type="button" aria-label="Sobre a descrição" onClick={() => setHint((current) => (current === slot ? null : slot))} className={cn('relative grid h-[18px] w-[18px] place-items-center rounded-full border border-[#D9D6EE] bg-white text-[11px] font-semibold text-[#6B7090]', lift)}>
                    i
                    <span className={cn('absolute bottom-[calc(100%+9px)] left-[-8px] z-10 w-[230px] rounded-xl bg-[#161B33] px-3 py-2 text-left text-[12px] leading-[1.45] font-normal tracking-normal text-white normal-case transition', hint === slot ? 'opacity-100' : 'pointer-events-none opacity-0')}>Os usuários, ao passarem o mouse por cima do pódio, visualizarão essa descrição.</span>
                  </button>
                </div>
                <textarea
                  value={notes[slot]}
                  maxLength={200}
                  placeholder="Descrição"
                  onChange={(event) => setNotes((current) => current.map((item, index) => (index === slot ? event.target.value : item)))}
                  className="mt-2 min-h-[84px] w-full resize-y rounded-2xl border border-transparent bg-[#F4F3F8] px-4 py-3 text-[15px] text-[#241B33] outline-none transition-[min-height] duration-200 focus:min-h-[180px] focus:border-[#4600F3] focus:bg-white"
                />
                <p className="mt-1 text-right text-[12px] text-[#8A7C98]">{notes[slot].length}/200</p>
              </section>
            );
          })}
          <p className="mt-3 min-h-[18px] text-[13px] text-[#EF4444]">{error}</p>
        </div>
        <div className="flex items-center gap-2 border-t border-[#E5DDF8] px-5 py-3">
          <button type="button" aria-label="Pré-visualizar" onClick={() => setPreview(true)} className={cn('grid h-12 w-12 place-items-center rounded-full bg-white text-[#8A7C98] shadow-[0_6px_18px_rgba(70,0,243,0.16)] hover:text-[#4600F3]', lift)}><Eye className="h-5 w-5" /></button>
          <span className="flex-1" />
          <button type="button" onClick={onClose} className={cn('rounded-full px-4 py-3 text-[15px] font-medium text-[#8A7C98] hover:text-[#4600F3]', lift)}>Cancelar</button>
          <button type="button" disabled={busy} onClick={() => void save()} className={cn('inline-flex items-center gap-2 rounded-full bg-[#4600F3] px-7 py-3.5 text-[15px] font-semibold text-white shadow-[0_8px_18px_rgba(70,0,243,0.27)] hover:bg-[#3600C2] disabled:opacity-40', lift)}><Send className="h-4 w-4" /> Salvar</button>
        </div>
      </div>
      {preview ? (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#1b163a66] p-4" onClick={(event) => { event.stopPropagation(); setPreview(false); }}>
          <div role="dialog" aria-modal="true" aria-labelledby="podio-manual-preview" className="w-full max-w-[480px] rounded-[28px] bg-white px-6 pt-5 pb-6 shadow-[0_30px_80px_rgba(27,22,58,0.33)]" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between gap-3">
              <h2 id="podio-manual-preview" className="flex items-center gap-2 text-[20px] font-medium text-[#241B33]"><Eye className="h-5 w-5 text-[#4600F3]" /> Pré-visualização</h2>
              <button type="button" aria-label="Fechar pré-visualização" onClick={() => setPreview(false)} className={cn('grid h-8 w-8 place-items-center rounded-full text-[#8A7C98] hover:bg-[#F6F3FF] hover:text-[#4600F3]', lift)}><X className="h-4 w-4" /></button>
            </div>
            {title.trim() ? <p className="mt-3 text-center text-[13px] text-[#8A7C98]">{title.trim()} · {MONTHS[month - 1]}/{year}</p> : <p className="mt-3 text-center text-[13px] text-[#8A7C98]">{MONTHS[month - 1]}/{year}</p>}
            <PodiumPreview ranking={ranking} mode="manual" channel={channel} />
          </div>
        </div>
      ) : null}
    </div>,
    document.body,
      )}
      {monthOpen && listBox ? createPortal(
        <div
          role="listbox"
          aria-label="Meses do pódio"
          style={{ top: listBox.top, left: listBox.left, width: listBox.width }}
          className="fixed z-[90] max-h-[230px] overflow-auto rounded-[22px] bg-white p-2 shadow-[0_14px_40px_rgba(70,0,243,0.19)]"
          onClick={(event) => event.stopPropagation()}
        >
          {MONTHS.map((name, index) => (
            <button
              key={name}
              type="button"
              role="option"
              aria-selected={month === index + 1}
              onClick={() => { setMonth(index + 1); setMonthOpen(false); }}
              className={cn('flex w-full items-center rounded-2xl px-3 py-2.5 text-left text-[15px] hover:bg-[#F8F6FF] hover:shadow-[0_6px_20px_rgba(70,0,243,0.15)]', lift, month === index + 1 ? 'bg-[#F4F0FE]' : '')}
            >
              <span className="min-w-0 flex-1 truncate">{name}</span>
            </button>
          ))}
        </div>,
        document.body,
      ) : null}
      {yearOpen && listBox ? createPortal(
        <div
          role="listbox"
          aria-label="Anos do pódio"
          style={{ top: listBox.top, left: listBox.left, width: listBox.width }}
          className="fixed z-[90] max-h-[230px] overflow-auto rounded-[22px] bg-white p-2 shadow-[0_14px_40px_rgba(70,0,243,0.19)]"
          onClick={(event) => event.stopPropagation()}
        >
          {yearChoices().map((item) => (
            <button
              key={item}
              type="button"
              role="option"
              aria-selected={year === item}
              onClick={() => { setYear(item); setYearOpen(false); }}
              className={cn('flex w-full items-center rounded-2xl px-3 py-2.5 text-left text-[15px] hover:bg-[#F8F6FF] hover:shadow-[0_6px_20px_rgba(70,0,243,0.15)]', lift, year === item ? 'bg-[#F4F0FE]' : '')}
            >
              <span className="min-w-0 flex-1 truncate">{item}</span>
            </button>
          ))}
        </div>,
        document.body,
      ) : null}
    </>
  );
};
