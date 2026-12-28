import { PersonFace } from '@/components/social/PersonFace';
import { shownAvatar, useLivePhoto } from '@/lib/session';
import { foldTeam } from '@/lib/teamDirectory';
import { useTeamDirectory } from '@/lib/useTeamDirectory';
import { cn } from '@/lib/utils';
import { Calendar, ChevronLeft, ChevronRight, Crown, Mail, MessageCircle, Phone, Trophy, type LucideIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FC, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { GoalsPayload } from '@/components/recognition/GoalsCenter';

type Podium = NonNullable<GoalsPayload['podiums']>[number];
type Ranking = Podium['ranking'][number];
type Metric = NonNullable<Ranking['metrics']>[number];

const STEP = {
  1: { strong: '#4600F3', height: 'h-32', avatar: 'h-[68px] w-[68px]' },
  2: { strong: '#DB2777', height: 'h-24', avatar: 'h-12 w-12' },
  3: { strong: '#6B33F6', height: 'h-20', avatar: 'h-12 w-12' },
} as const;

const MODE_ORDER = ['overall', 'custom', 'manual'] as const;

function podiumMode(item: { mode?: string } | undefined) {
  if (item?.mode === 'custom') return 'custom';
  if (item?.mode === 'manual') return 'manual';
  return 'overall';
}
const CATEGORIES: { id: 'Ligação' | 'Chat' | 'E-mail'; Icon: LucideIcon }[] = [
  { id: 'Ligação', Icon: Phone },
  { id: 'Chat', Icon: MessageCircle },
  { id: 'E-mail', Icon: Mail },
];

const TOOLTIP_LABEL: Record<string, string> = {
  resolvidosCount: 'Tickets resolvidos',
  resolvidos: 'Tickets resolvidos',
  transferidos: 'Tickets transferidos',
  primeira: 'Tempo de primeira resposta',
  resolucao: 'Tempo médio de resolução',
  atendidas: 'Ligações atendidas',
  perdidas: 'Ligações perdidas sem resgate',
  espera: 'Tempo de espera',
  duracao: 'Duração da ligação',
  faltas: 'Faltas sem atestado',
};

const CALL_METRICS = new Set(['atendidas', 'perdidas', 'espera', 'duracao']);
const DESK_METRICS = new Set(['resolvidosCount', 'resolvidos', 'transferidos', 'primeira', 'resolucao', 'satisfacao']);

function metricApplies(id: string, funcao: string, channel = '') {
  if (!id || id === 'faltas' || id.startsWith('c:')) return true;
  const category = funcao || channel;
  if (category === 'Ligação') return CALL_METRICS.has(id);
  if (category === 'Chat' || category === 'E-mail') return DESK_METRICS.has(id);
  return !CALL_METRICS.has(id);
}

function monthTitle() {
  const label = new Date().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1).replace(' de ', ' ');
}

function percentText(value: number | null | undefined) {
  if (value == null) return '0%';
  return `${String(value).replace('.', ',')}%`;
}

function metricLabel(item: Metric) {
  return TOOLTIP_LABEL[item.id] || item.name;
}

function asMinutes(value: number) {
  if (!Number.isFinite(value)) return value;
  if (value > 0 && value < 1) return value < 0.1 ? Math.round(value * 1440 * 100) / 100 : Math.round(value * 100);
  return value;
}

function metricShown(item: Metric) {
  if (item.value == null) return item.shown || '—';
  if (['primeira', 'resolucao', 'espera', 'duracao'].includes(item.id)) {
    const minutes = asMinutes(item.value);
    const shown = Math.abs(minutes - Math.round(minutes)) < 0.001 ? String(Math.round(minutes)) : String(minutes).replace('.', ',');
    return `${shown} min`;
  }
  return item.shown || String(item.value);
}

function metricLine(item: Metric, mode: string) {
  const label = metricLabel(item);
  const raw = metricShown(item);
  if (mode === 'overall') return `${label} - ${raw} - ${percentText(item.contribution)}`;
  return `${label} - ${raw}`;
}

const PodiumTip: FC<{ anchor: HTMLElement; children: ReactNode }> = ({ anchor, children }) => {
  const tip = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ top: 0, left: 0, width: 300 });
  useLayoutEffect(() => {
    function place() {
      const origin = anchor.getBoundingClientRect();
      const width = Math.min(320, Math.max(220, window.innerWidth - 16));
      const height = tip.current?.offsetHeight ?? 120;
      let left = origin.left + origin.width / 2 - width / 2;
      left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
      const above = origin.top - height - 12;
      const top = above >= 8 ? above : Math.min(origin.bottom + 12, window.innerHeight - height - 8);
      setBox({ top, left, width });
    }
    place();
    const frame = window.requestAnimationFrame(place);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor]);
  return createPortal(
    <div
      ref={tip}
      role="tooltip"
      className="pointer-events-none fixed z-[200] rounded-xl border border-[#E5DDF8] bg-white px-3 py-2 text-left shadow-[0_12px_28px_rgba(70,0,243,0.16)]"
      style={{ top: box.top, left: box.left, width: box.width }}
    >
      {children}
    </div>,
    document.body,
  );
};

const PersonCard: FC<{ person: Ranking; mode: string; channel?: string }> = ({ person, mode, channel = '' }) => {
  const roster = useTeamDirectory();
  useLivePhoto();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const place = (person.place === 2 || person.place === 3 ? person.place : 1) as 1 | 2 | 3;
  const tone = STEP[place];
  const score =
    mode === 'manual'
      ? ''
      : mode === 'overall' && person.score != null
        ? percentText(person.score)
        : (person.displayScore || (person.score == null ? '—' : String(person.score)));
  const member = roster.find((item) => item.id === person.userId || foldTeam(item.name) === foldTeam(person.name));
  const shownName = member?.name || person.name;
  const role = member?.role ?? '';
  const funcao = member?.funcao ?? '';
  const touch = typeof window !== 'undefined' && window.matchMedia('(hover: none)').matches;
  const metrics = (person.metrics ?? []).filter((item) => metricApplies(item.id, funcao, channel));
  const lines = mode === 'manual'
    ? [person.description?.trim() || 'Sem descrição gravada.']
    : person.detailsAvailable && metrics.length ? metrics.map((item) => metricLine(item, mode)) : [];
  if (mode !== 'manual' && person.voided) lines.unshift(`Regra: ${person.voided}`);
  if (mode === 'overall' && person.score != null) lines.push(`Total: ${percentText(person.score)}`);
  useEffect(() => {
    if (!open || !touch) return;
    function close(event: Event) {
      if (trigger.current && event.target instanceof Node && trigger.current.contains(event.target)) return;
      setOpen(false);
    }
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open, touch]);
  return (
    <div className="relative z-10 flex min-w-0 flex-col items-center overflow-visible text-center">
      <div className="relative mb-2" aria-hidden="true">
        <span className={cn('block overflow-hidden rounded-full', tone.avatar)} style={{ boxShadow: `0 0 0 3px #fff, 0 0 0 5px ${tone.strong}` }}>
          <PersonFace src={shownAvatar(member?.id || person.userId, shownName, member?.avatar?.trim() ?? '')} className="h-full w-full rounded-full object-cover" iconClassName={place === 1 ? 'h-8 w-8' : 'h-6 w-6'} />
        </span>
        <div
          className={cn('absolute flex items-center justify-center rounded-full bg-white', place === 1 ? '-top-3.5 left-1/2 h-7 w-7 -translate-x-1/2' : '-right-1 -bottom-1 h-6 w-6')}
          style={{ boxShadow: `0 0 0 2px ${tone.strong}` }}
        >
          <Crown className={place === 1 ? 'h-4 w-4' : 'h-3.5 w-3.5'} style={{ color: tone.strong }} />
        </div>
      </div>
      <p className="max-w-[5.5rem] truncate text-[13px] font-medium text-[#241B33]" title={shownName}>{shownName}</p>
      {role ? <p className="max-w-[5.5rem] truncate text-[11px] text-[#8A7C98]">{role}</p> : null}
      {score ? <p className="text-[13px] tabular-nums text-[#8A7C98]">{score}</p> : null}
      <button
        ref={trigger}
        type="button"
        aria-label={mode === 'manual' ? `Descrição de ${shownName}` : `Detalhe da pontuação de ${shownName}`}
        aria-expanded={open}
        className={cn('mt-2 w-[5.5rem] rounded-t-xl text-left', tone.height)}
        style={{ background: tone.strong }}
        onMouseEnter={() => { if (!touch) setOpen(true); }}
        onMouseLeave={() => { if (!touch) setOpen(false); }}
        onFocus={() => { if (!touch) setOpen(true); }}
        onBlur={() => { if (!touch) setOpen(false); }}
        onClick={() => { if (touch) setOpen((value) => !value); }}
      >
        <span className="flex h-8 items-center justify-center font-medium text-white">{place}</span>
      </button>
      {open && trigger.current ? (
        <PodiumTip anchor={trigger.current}>
          {lines.length ? (
            <ul className="grid gap-1 text-[11.5px] leading-4 text-[#4A1C73]">
              {lines.map((line) => (
                <li key={line} className="whitespace-normal break-words">{line}</li>
              ))}
            </ul>
          ) : (
            <p className="text-[11.5px] leading-4 text-[#8A7C98]">Sem detalhe gravado.</p>
          )}
        </PodiumTip>
      ) : null}
    </div>
  );
};

export const PodiumStage: FC<{
  podiums: Podium[];
  periodKey: string;
  onPeriod: (key: string) => void;
}> = ({ podiums, periodKey, onPeriod }) => {
  const periods = useMemo(() => {
    const keys = [...new Set(podiums.map((item) => item.periodKey).filter(Boolean))];
    return keys.sort((left, right) => left.localeCompare(right)).map((key) => ({
      key,
      label: podiums.find((item) => item.periodKey === key)?.periodLabel || key,
    }));
  }, [podiums]);
  const periodIndex = periods.findIndex((item) => item.key === periodKey);
  const [channel, setChannel] = useState<(typeof CATEGORIES)[number]['id']>('Ligação');
  const channelPicked = useRef(false);
  useEffect(() => { channelPicked.current = false; }, [periodKey]);
  useEffect(() => {
    if (channelPicked.current) return;
    const filled = CATEGORIES.find((item) => podiums.some((entry) => entry.periodKey === periodKey && entry.channel === item.id && entry.ranking?.length));
    const currentHasPeople = podiums.some((entry) => entry.periodKey === periodKey && entry.channel === channel && entry.ranking?.length);
    if (filled && !currentHasPeople) setChannel(filled.id);
  }, [periodKey, podiums, channel]);
  const forPeriod = podiums.filter((item) => item.periodKey === periodKey && item.channel === channel);
  const modes = MODE_ORDER.filter((mode) => forPeriod.some((item) => podiumMode(item) === mode));
  const newestMode = [...forPeriod].sort((left, right) => String(right.computedAt ?? '').localeCompare(String(left.computedAt ?? '')))[0];
  const newestStamp = newestMode?.computedAt ?? '';
  const modePicked = useRef(false);
  const [mode, setMode] = useState(podiumMode(newestMode) || modes[0] || 'overall');
  useEffect(() => { modePicked.current = false; }, [periodKey, channel, newestStamp]);
  useEffect(() => {
    if (modePicked.current && modes.includes(mode as typeof MODE_ORDER[number])) return;
    if (newestMode) setMode(podiumMode(newestMode));
    else if (!modes.includes(mode as typeof MODE_ORDER[number])) setMode(modes[0] || 'overall');
  }, [periodKey, channel, newestStamp, modes.join('|')]);
  const active = forPeriod.find((item) => podiumMode(item) === mode) ?? forPeriod[0];
  const standing = active?.ranking ?? [];
  const subtitle = active
    ? (active.mode === 'custom' || active.mode === 'manual' ? active.modeLabel : `${active.modeLabel} — ${active.periodLabel}`)
    : 'Ainda não há resultados confirmados no Banco de Dados';

  return (
    <section className="overflow-visible rounded-[22px] border border-[#EDE7FE] bg-white px-4 py-4 shadow-[0_8px_22px_rgba(70,0,243,0.04)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#EDE7FE] text-[#4600F3]"><Trophy className="h-4 w-4" /></span>
          <div>
            <h2 className="text-[16px] font-medium text-[#241B33]">Pódio do mês</h2>
            <p className="text-[12.5px] text-[#8A7C98]">{subtitle}</p>
          </div>
        </div>
        <div className="ml-auto grid w-max max-w-full shrink-0 grid-cols-1 gap-2">
          {periods.length > 0 ? (
            <div className="flex h-11 w-full items-center justify-between gap-1 rounded-2xl bg-white px-1.5 text-base font-semibold text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
              <button type="button" aria-label="Período anterior" disabled={periodIndex <= 0} onClick={() => onPeriod(periods[periodIndex - 1].key)} className="grid h-8 w-8 place-items-center rounded-xl disabled:opacity-30"><ChevronLeft className="h-4 w-4" /></button>
              <span className="inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 px-1"><Calendar className="h-4 w-4 shrink-0 text-blue-600" /><span className="truncate">{active?.periodLabel || monthTitle()}</span></span>
              <button type="button" aria-label="Período seguinte" disabled={periodIndex < 0 || periodIndex >= periods.length - 1} onClick={() => onPeriod(periods[periodIndex + 1].key)} className="grid h-8 w-8 place-items-center rounded-xl disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button>
            </div>
          ) : (
            <p className="flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl bg-white px-4 text-base font-semibold text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
              <Calendar className="h-4 w-4 text-blue-600" /> {monthTitle()}
            </p>
          )}
          <div className="grid w-full grid-cols-3 gap-2">
            {CATEGORIES.map((item) => (
              <button
                key={item.id}
                type="button"
                title={item.id}
                aria-label={item.id}
                aria-pressed={channel === item.id}
                onClick={() => { channelPicked.current = true; setChannel(item.id); }}
                className={cn('grid h-11 place-items-center rounded-2xl transition', channel === item.id ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/25' : 'bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600')}
              >
                <item.Icon className="h-4 w-4" aria-hidden="true" strokeWidth={2} />
              </button>
            ))}
          </div>
        </div>
      </div>
      {modes.length > 1 ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {modes.map((item) => (
            <button key={item} type="button" onClick={() => { modePicked.current = true; setMode(item); }} className={cn('rounded-full px-3 py-1 text-[12px] font-medium transition duration-200 hover:-translate-y-0.5', mode === item ? 'bg-[#4600F3] text-white' : 'border border-[#DDD4F5] text-[#3600C2]')}>
              {item === 'custom' ? 'Critério personalizado' : item === 'manual' ? (forPeriod.find((entry) => entry.mode === item)?.modeLabel || 'Pódio manual') : forPeriod.find((entry) => entry.mode === item)?.modeLabel ?? item}
            </button>
          ))}
        </div>
      ) : null}
      <PodiumPreview ranking={standing} mode={podiumMode(active)} channel={channel} />
    </section>
  );
};

export const PodiumPreview: FC<{ ranking: Ranking[]; mode?: string; channel?: string }> = ({ ranking, mode = 'manual', channel = '' }) => (
  <div className="mx-auto mt-5 max-w-xl overflow-visible">
    <div className="grid grid-cols-3 items-end gap-4 overflow-visible pt-4">
      {([ranking.find((row) => row.place === 2), ranking.find((row) => row.place === 1), ranking.find((row) => row.place === 3)]).map((person, index) => (
        person ? <PersonCard key={`${person.place}-${person.userId}`} person={person} mode={mode} channel={channel} /> : <div key={`vazio-${index}`} className="min-h-[120px]" />
      ))}
    </div>
  </div>
);
