import { LOGIN_REQUIRED } from '@/lib/loginGate';
import { authHeaders, getDemoId } from '@/lib/session';
import { cn } from '@/lib/utils';
import { buildGoalsAssistantTemplate } from '@/data/goalsAssistantTemplate';
import { currentTeam, refreshTeam } from '@/lib/useTeamDirectory';
import { ManualPodiumDialog } from '@/components/recognition/ManualPodiumDialog';
import { ArrowLeftRight, BarChart3, Bot, Calendar, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Clock, Copy, FileText, MessageCircle, Pencil, Phone, Plus, Send, Settings2, Smile, Sparkles, Star, Ticket, Timer, Trash2, Trophy, User, X } from 'lucide-react';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type FC, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';

type Rule = { indicator: string; op: string; value: number; valueTo?: number | null; period?: string };
type PendingRules = {
  period: string;
  periodKey?: string;
  periodLabel?: string;
  rules: Rule[];
  name: string;
  explanation: string;
  combine: 'all' | 'any';
  subsetor: string;
  weights: { resolvidos: number; primeira: number; resolucao: number } | null;
  rows?: Row[];
  sourceText?: string;
  comparisons?: { userId: string; name: string; sourceName: string; values: Values; indicators: { indicator: string; value: number | null; target: number; op: string; met: boolean | null }[] }[];
};
type Values = { resolvidos: number | null; resolvidosCount: number | null; transferidos: number | null; primeira: number | null; resolucao: number | null; satisfacao?: number | null; atendidas?: number | null; perdidas?: number | null; espera?: number | null; duracao?: number | null; faltas?: number | null };
type Row = {
  sourceName: string;
  userId: string;
  name: string;
  subsetor: string;
  ambiguous: { id: string; name: string; subsetor: string }[];
  values: Values;
  goal: { resolvidos?: { target: number | null; direction?: string }; primeira?: { target: number | null; direction?: string }; resolucao?: { target: number | null; direction?: string }; transferidos?: { target: number | null }; transferidosMode?: string };
  states?: Record<string, string>;
  overall?: number | null;
};
export type GoalImport = {
  id: string;
  periodKey: string;
  label: string;
  rows: Row[];
  ranking: { userId: string; name: string; place: number; overall?: number | null; values: Values; subsetor: string }[];
  display?: { mode: string; indicator?: string; templateId?: string };
  goals: { subsetor: string; goal: Row['goal'] }[];
  approvedBy: string;
  approvedAt: string;
};
type LedgerValues = Values;
type LedgerRecord = {
  id: string;
  userId: string;
  sourceName: string;
  name: string;
  periodKey: string;
  periodLabel: string;
  values: LedgerValues;
  changes: Record<string, string>;
  updatedAt: string;
  pending: boolean;
  note: string;
  candidates: { id: string; name: string }[];
  history: { at: string; values: LedgerValues }[];
};
type Person = { id: string; name: string; funcao: string; role: string; aliases: string[] };
type Template = { id: string; name: string; description: string; period: string; periodKey?: string; periodLabel?: string; rules: Rule[] };
type BankIndicator = { field: string; name: string; value: number; met: boolean | null; target?: number | null; op?: string };
type BankPeriod = {
  key: string;
  label: string;
  goals: { indicator: string; name: string; value: number; op: string; periodLabel: string }[];
  people: { userId: string; name: string; periodKey: string; periodLabel: string; pending: boolean; history: { at: string; values: LedgerValues }[]; indicators: BankIndicator[] }[];
  pending: { id: string; sourceName: string; periodLabel: string; pending: boolean; indicators: BankIndicator[] }[];
  overall?: { selected?: string[]; weights?: Record<string, number>; scores?: { userId: string; name: string; score: number; place: number }[] } | null;
  notes?: { id: string; text: string; kind: 'note' | 'rule'; channels?: string[]; effect?: string }[];
};
type ConferenceResult = { indicator: string; name: string; value: number; unit: string; target: number | null; op: string; met: boolean | null; status: string };
type ConferencePerson = { userId: string; name: string; sourceName: string; subsetor: string; identified: boolean; values?: Values; results: ConferenceResult[] };
type ConferenceGoal = { indicator: string; name: string; op: string; value: number; valueTo?: number | null; unit: string; period?: string };
type GoalsConference = {
  id: string;
  sourceText: string;
  mode?: string;
  period: { kind: string; key: string; label: string };
  goals: ConferenceGoal[];
  people: ConferencePerson[];
  overall?: {
    weights?: { resolvidos?: number; transferidos?: number; satisfacao?: number; primeira?: number; resolucao?: number; floor: number };
    selected?: string[];
    excluded?: string[];
    excludes?: string[];
    scores?: { userId: string; name: string; score: number; place: number; parts?: Record<string, { contribution: number; weight: number; name: string; value?: number | null; best?: number | null; eligible?: boolean; reason?: string; score?: number }> }[];
  } | null;
  fingerprint?: string;
  notes?: { id: string; text: string; kind: 'note' | 'rule'; channels?: string[]; effect?: string }[];
};
type Criterion = { mode: 'preset' | 'custom' | 'overall'; indicator?: string; templateId?: string };
export type GoalsPayload = {
  canManage: boolean;
  currentKey: string;
  criterion?: Criterion;
  weights: { resolvidos: number; primeira: number; resolucao: number; floor: number; satisfacao?: number };
  tieBreak: string[];
  people: Person[];
  templates: Template[];
  imports: GoalImport[];
  ledger?: {
    records: LedgerRecord[];
    ranking: { place: number; userId: string; name: string; values: LedgerValues; count?: number | string }[];
    applied?: { place: number; userId: string; name: string; values: LedgerValues; count?: number | string }[];
  };
  bank?: { periods: BankPeriod[] };
  podiums?: {
    periodKey: string;
    periodLabel: string;
    mode?: 'preset' | 'overall' | 'custom' | 'manual';
    modeLabel?: string;
    channel?: 'Ligação' | 'Chat' | 'E-mail' | '';
    selected?: string[];
    weights?: Record<string, number>;
    detailsAvailable?: boolean;
    ranking: {
      place: number;
      userId: string;
      name: string;
      score: number | null;
      displayScore?: string;
      detailsAvailable?: boolean;
      voided?: string;
      description?: string;
      metrics?: {
        id: string;
        name: string;
        value: number | null;
        unit?: string;
        shown?: string;
        weight?: number;
        contribution?: number;
        eligible?: boolean;
        met?: boolean | null;
        reason?: string;
        condition?: string;
        target?: number | null;
      }[];
    }[];
    basis?: {
      origin?: string;
      periodLabel?: string;
      modeLabel?: string;
      summary?: string;
      indicators?: { id: string; name: string; condition?: string; weight?: number | null }[];
    };
    computedAt?: string;
  }[];
  currentPodiumKey?: string;
  updatedAt?: string;
};

const LEDGER_FIELDS = [
  ['resolvidosCount', 'Tickets resolvidos'],
  ['resolvidos', 'Tickets resolvidos (%)'],
  ['transferidos', 'Tickets transferidos'],
  ['primeira', 'Primeira resposta'],
  ['resolucao', 'Tempo médio de resolução'],
  ['satisfacao', 'Satisfação'],
  ['atendidas', 'Ligações atendidas'],
  ['perdidas', 'Ligações perdidas sem resgate'],
  ['espera', 'Tempo de espera'],
  ['duracao', 'Duração da ligação'],
  ['faltas', 'Faltas sem atestado'],
] as const;
const CALL_ONLY_FIELDS = new Set(['atendidas', 'perdidas', 'espera', 'duracao']);
const TICKET_FIELDS = new Set(['resolvidosCount', 'resolvidos', 'transferidos', 'primeira', 'resolucao']);

function fieldForPerson(field: string, funcao: string) {
  if (funcao === 'Ligação') return CALL_ONLY_FIELDS.has(field) || field === 'faltas';
  if (funcao === 'Chat' || funcao === 'E-mail') return TICKET_FIELDS.has(field) || field === 'faltas' || field.startsWith('c:');
  return !CALL_ONLY_FIELDS.has(field);
}

const TIME_FIELDS = new Set(['primeira', 'resolucao', 'espera', 'duracao']);

function asMinutes(value: number) {
  if (!Number.isFinite(value)) return value;
  if (value > 0 && value < 1) return value < 0.1 ? Math.round(value * 1440 * 100) / 100 : Math.round(value * 100);
  return value;
}

function minuteLabel(value: number) {
  const minutes = asMinutes(value);
  const shown = Math.abs(minutes - Math.round(minutes)) < 0.001 ? String(Math.round(minutes)) : String(Math.round(minutes * 100) / 100).replace('.', ',');
  return `${shown} min`;
}

function ledgerText(field: string, value: number | null) {
  if (value === null || value === undefined) return '';
  if (field === 'resolvidos' || field === 'satisfacao') return `${value}%`;
  if (TIME_FIELDS.has(field)) return minuteLabel(value);
  return String(value);
}

function clock(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

const METRICS = [
  ['resolvidos', 'Tickets resolvidos'],
  ['transferidos', 'Tickets transferidos'],
  ['primeira', 'Tempo de primeira resposta'],
  ['resolucao', 'Tempo médio de resolução'],
] as const;

const OVERALL_OPTIONS = [
  { id: 'resolvidosCount', weightKey: 'resolvidos', label: 'Tickets resolvidos' },
  { id: 'transferidos', weightKey: 'transferidos', label: 'Tickets transferidos' },
  { id: 'primeira', weightKey: 'primeira', label: 'Tempo de primeira resposta' },
  { id: 'resolucao', weightKey: 'resolucao', label: 'Tempo médio de resolução' },
  { id: 'atendidas', weightKey: 'atendidas', label: 'Ligações atendidas' },
  { id: 'perdidas', weightKey: 'perdidas', label: 'Ligações perdidas sem resgate' },
  { id: 'espera', weightKey: 'espera', label: 'Tempo de espera' },
  { id: 'duracao', weightKey: 'duracao', label: 'Duração da ligação' },
  { id: 'faltas', weightKey: 'faltas', label: 'Faltas sem atestado' },
] as const;

const RULE_NAMES: Record<string, string> = {
  resolvidos: 'Tickets resolvidos (%)',
  resolvidosCount: 'Tickets resolvidos',
  primeira: 'Tempo de primeira resposta',
  resolucao: 'Tempo médio de resolução',
  transferidos: 'Tickets transferidos',
  satisfacao: 'Satisfação',
  atendidas: 'Ligações atendidas',
  perdidas: 'Ligações perdidas sem resgate',
  espera: 'Tempo de espera',
  duracao: 'Duração da ligação',
  faltas: 'Faltas sem atestado',
};
const RULE_OPS: Record<string, string> = { gt: '>', gte: '>=', lt: '<', lte: '<=', eq: '=', between: 'entre' };
const RULE_UNITS: Record<string, string> = { resolvidos: '%', satisfacao: '%', primeira: ' min', resolucao: ' min', espera: ' min', duracao: ' min' };

function ruleConference(rule: Rule & { name?: string }, periodLabel?: string) {
  const name = rule.name || RULE_NAMES[rule.indicator] || rule.indicator.replace(/^c:/, '').replace(/-/g, ' ');
  const unit = RULE_UNITS[rule.indicator] ?? '';
  const amount = TIME_FIELDS.has(rule.indicator) ? minuteLabel(rule.value).replace(/ min$/, '') : String(rule.value);
  const amountTo = rule.valueTo == null ? '' : TIME_FIELDS.has(rule.indicator) ? minuteLabel(rule.valueTo).replace(/ min$/, '') : String(rule.valueTo);
  const value = rule.op === 'between' ? `${amount} a ${amountTo}${unit}` : `${amount}${unit}`;
  const sign = RULE_OPS[rule.op] ?? rule.op;
  const when = periodLabel || (rule.period === 'month' ? 'mês' : rule.period === 'week' ? 'semana' : '');
  return `${name} | ${value} | ${sign} | ${when}`;
}

type ChatMessage = { id: string; from: 'bot' | 'user'; text: string };
type Phase = 'idle' | 'custom' | 'overall';

function headers() {
  return { ...authHeaders(), ...(LOGIN_REQUIRED ? {} : { 'x-unica-demo': getDemoId() }) };
}

function tone(state?: string) {
  if (state === 'met') return 'text-[#157A3A]';
  if (state === 'miss') return 'text-[#B42318]';
  if (state === 'pending') return 'text-[#A16207]';
  return 'text-[#5C5168]';
}

async function send(path: string, method: string, body?: unknown) {
  const response = await fetch(path, { method, credentials: 'include', headers: headers(), body: body ? JSON.stringify(body) : undefined });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || data.message || 'erro'), { status: response.status, data });
  if (data.kind === 'storage' || data.storage === 'unavailable') {
    throw Object.assign(new Error(data.reply || 'Não foi possível ler o banco de metas.'), { status: 503, data });
  }
  return data;
}

function sameCriterion(left?: Criterion, right?: Criterion) {
  return left?.mode === right?.mode && (left?.indicator ?? '') === (right?.indicator ?? '') && (left?.templateId ?? '') === (right?.templateId ?? '');
}

type Board = {
  goals: GoalsPayload;
  selected: Criterion;
  phase: Phase;
  preview: { periodKey: string; warnings: string[]; rows: Row[] } | null;
  periodKey: string;
  replace: boolean;
  setPeriodKey: (value: string) => void;
  setReplace: (value: boolean) => void;
  pendingRules: PendingRules | null;
  setPendingRules: (value: PendingRules | null) => void;
  conference: GoalsConference | null;
  pendingPodium: Criterion | null;
  confirmPodium: (next?: Criterion) => Promise<void>;
  cancelProposal: () => void;
  messages: ChatMessage[];
  draft: string;
  setDraft: (value: string) => void;
  busy: boolean;
  choose: (next: Criterion, silent?: boolean) => Promise<void>;
  onChange: (goals: GoalsPayload) => void;
  startCustom: () => void;
  startOverall: () => void;
  talk: (text: string) => Promise<void>;
  approveWith: (reportText: string) => Promise<void>;
  patchRow: (index: number, patch: Partial<Row>) => void;
  saveTemplate: () => Promise<void>;
  onFile: (file: File) => void;
  lastReport: string;
};

const BoardContext = createContext<Board | null>(null);

function useBoard() {
  const board = useContext(BoardContext);
  if (!board) throw new Error('goals');
  return board;
}

export const GoalsProvider: FC<{
  goals: GoalsPayload;
  week: string;
  onWeek: (key: string) => void;
  onChange: (goals: GoalsPayload) => void;
  children: ReactNode;
}> = ({ goals, week, onWeek, onChange, children }) => {
  const [draft, setDraft] = useState('');
  const [preview, setPreview] = useState<{ periodKey: string; warnings: string[]; rows: Row[] } | null>(null);
  const [periodKey, setPeriodKey] = useState(week || goals.currentKey);
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [pendingRules, setPendingRules] = useState<PendingRules | null>(null);
  const [conference, setConference] = useState<GoalsConference | null>(null);
  const [pendingPodium, setPendingPodium] = useState<Criterion | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([{
    id: 'hello',
    from: 'bot',
    text: 'Envie metas ou resultados no chat. Os dados identificados são gravados no Banco dos relatórios. O pódio só muda com pedido explícito e confirmação.',
  }]);
  const lastReport = useRef('');
  const saving = useRef(false);
  const selected = goals.criterion?.mode === 'custom'
    ? goals.criterion
    : { ...(goals.criterion ?? { indicator: 'resolvidos', templateId: '' }), mode: 'overall' as const };

  function say(from: ChatMessage['from'], text: string) {
    setMessages((current) => [...current, { id: `${Date.now()}-${from}-${current.length}`, from, text }]);
  }

  async function choose(next: Criterion) {
    if (!goals.canManage) return;
    if (sameCriterion(selected, next)) {
      setPhase('idle');
      return;
    }
    try {
      const data = await send('/api/goals/criterion', 'POST', { ...next, periodKey: week || goals.currentKey });
      onChange({ ...data, canManage: goals.canManage, people: goals.people });
      setPhase('idle');
      toast.success('Critério salvo para esta configuração.');
    } catch {
      toast.error('Não foi possível salvar o critério.');
    }
  }

  function startCustom() {
    setPhase('custom');
    setPendingPodium(null);
    say('bot', 'Critérios personalizados: descreva um indicador inédito, a meta, a condição e o período.');
  }

  function startOverall() {
    setPhase('overall');
    setPendingPodium(null);
    say('bot', 'Desempenho geral: envie as metas e os resultados. A pontuação usa os indicadores aplicáveis à categoria do colaborador, com pesos iguais. O pódio não muda até você pedir e confirmar.');
  }

  function cancelProposal() {
    setPendingRules(null);
    setConference(null);
    setPendingPodium(null);
    say('bot', 'Cancelei esta conferência. O pódio não foi alterado.');
  }

  async function confirmPodium(next?: Criterion) {
    const criterion = next ?? pendingPodium;
    if (!criterion) return;
    await choose({ ...criterion, mode: criterion.mode === 'custom' ? 'custom' : 'overall' });
    const label = criterion.mode === 'custom' ? (METRICS.find((item) => item[0] === criterion.indicator)?.[1] ?? criterion.indicator) : 'desempenho geral';
    setPendingPodium(null);
    say('bot', `Pódio atualizado para ${label}. As metas e o Banco dos relatórios não foram alterados.`);
  }

  async function talk(text: string) {
    const source = text.trim();
    if (!source || busy) return;
    const normalized = source.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if ((conference || pendingRules) && /^(confirmar|aprovar|aprovar regra|aprovar criterio|confirmar metas)$/.test(normalized)) {
      say('user', source);
      setDraft('');
      await saveTemplate();
      return;
    }
    if (pendingPodium && /^(confirmar|confirmar podio|aprovar)$/.test(normalized)) {
      say('user', source);
      setDraft('');
      await confirmPodium();
      return;
    }
    if ((conference || pendingRules) && /^(cancelar|descartar)$/.test(normalized)) {
      say('user', source);
      setDraft('');
      cancelProposal();
      return;
    }
    say('user', source);
    setDraft('');
    setBusy(true);
    try {
      const history = messages.slice(-6).map((message) => ({ text: message.text }));
      const data = await send('/api/goals/center', 'POST', {
        text: source,
        history,
        mode: phase === 'idle' ? (selected.mode === 'custom' ? 'custom' : 'overall') : phase,
      });
      if (data.kind === 'saved' || data.kind === 'ledger' || data.kind === 'cleared') {
        onChange({ ...data, canManage: goals.canManage, people: data.people ?? goals.people });
        window.dispatchEvent(new Event('unica-goals-saved'));
        setConference(data.conference?.overall ? data.conference : null);
        setPendingRules(null);
        say('bot', String(data.reply ?? 'Dados registrados no Banco dos relatórios.'));
      } else if (data.kind === 'conference' && data.conference) {
        if (data.persist) {
          onChange({ ...data, canManage: goals.canManage, people: data.people ?? goals.people });
          window.dispatchEvent(new Event('unica-goals-saved'));
        }
        setConference(data.conference);
        setPendingRules(null);
        setPendingPodium(null);
        say('bot', String(data.reply ?? 'Dados registrados no Banco dos relatórios.'));
      } else if (data.kind === 'podium') {
        onChange({ ...data, canManage: goals.canManage, people: data.people ?? goals.people });
        window.dispatchEvent(new Event('unica-goals-saved'));
        setPendingPodium(null);
        setConference(null);
        setPendingRules(null);
        setPhase('idle');
        say('bot', String(data.reply ?? 'Pódio atualizado. As metas não foram alteradas.'));
      } else {
        say('bot', String(data.reply ?? ''));
        if (data.kind === 'clarify') {
          setConference(null);
          setPendingRules(null);
        }
      }
    } catch (error) {
      const data = error && typeof error === 'object' && 'data' in error ? (error as { data?: { kind?: string; reply?: string } }).data : undefined;
      say('bot', data?.reply || 'Não consegui falar com a IA agora. Nada foi alterado.');
    } finally {
      setBusy(false);
    }
  }

  async function approveWith(reportText: string) {
    if (!preview) return;
    const key = periodKey || preview.periodKey;
    if (!key) {
      toast.error('Escolha a semana desses resultados.');
      return;
    }
    try {
      const data = await send('/api/goals/approve', 'POST', {
        text: lastReport.current || reportText,
        periodKey: key,
        replace,
        display: selected,
        rows: preview.rows.map((row) => ({ sourceName: row.sourceName, userId: row.userId, values: row.values })),
      });
      setPreview(null);
      setReplace(false);
      onChange({ ...data, canManage: goals.canManage, people: goals.people });
      onWeek(key);
      toast.success('Importação aprovada. O pódio desta semana foi atualizado.');
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'duplicate') {
        say('bot', 'Esse relatório já foi importado.');
        toast.error('Esse relatório já foi importado.');
      } else if (code === 'period') {
        say('bot', 'Esta semana já tem um pódio aprovado. Marque substituir só esta semana se for isso mesmo.');
      } else {
        say('bot', 'Ainda há nomes ou valores para conferir.');
        toast.error('Ainda há nomes ou valores para conferir.');
      }
    }
  }

  function patchRow(index: number, patch: Partial<Row>) {
    setPreview((currentPreview) => currentPreview ? { ...currentPreview, rows: currentPreview.rows.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row) } : currentPreview);
  }

  async function saveTemplate() {
    if (saving.current || busy) return;
    if (conference) {
      saving.current = true;
      setBusy(true);
      try {
        const data = await send('/api/goals/center', 'POST', { action: 'confirm', text: 'confirmar', conference });
        onChange({ ...data, canManage: goals.canManage, people: data.people ?? goals.people });
        window.dispatchEvent(new Event('unica-goals-saved'));
        setConference(null);
        setPendingRules(null);
        setPhase('idle');
        say('bot', String(data.reply ?? 'Dados registrados no Banco dos relatórios.'));
      } catch {
        say('bot', 'Não consegui salvar. O pódio continua como estava.');
      } finally {
        saving.current = false;
        setBusy(false);
      }
      return;
    }
    if (!pendingRules) return;
    saving.current = true;
    const name = pendingRules.name.trim() || 'Metas da gestão';
    setBusy(true);
    try {
      const data = await send('/api/goals/templates', 'POST', {
        confirm: true,
        name,
        description: pendingRules.explanation,
        rules: pendingRules.rules,
        period: pendingRules.period,
        periodKey: pendingRules.periodKey,
        periodLabel: pendingRules.periodLabel,
        combine: pendingRules.combine,
        subsetor: pendingRules.subsetor,
        weights: pendingRules.weights,
      });
      onChange({ ...data, canManage: goals.canManage, people: goals.people });
      setPendingRules(null);
      setPhase('idle');
      say('bot', 'Metas da gestão gravadas. O pódio não foi alterado.');
    } catch {
      say('bot', 'Não consegui salvar. O pódio continua como estava.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function onFile(file: File) {
    if (!file.type.startsWith('text/') && !/\.(txt|csv|md)$/i.test(file.name)) {
      toast.error('Anexe um arquivo de texto com o relatório.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => void talk(String(reader.result ?? ''));
    reader.readAsText(file);
  }

  const value = useMemo<Board>(() => ({
    goals,
    selected,
    phase,
    preview,
    periodKey,
    replace,
    setPeriodKey,
    setReplace,
    pendingRules,
    setPendingRules,
    conference,
    pendingPodium,
    confirmPodium,
    messages,
    draft,
    setDraft,
    busy,
    choose,
    onChange,
    startCustom,
    startOverall,
    talk,
    approveWith,
    patchRow,
    saveTemplate,
    cancelProposal,
    onFile,
    lastReport: lastReport.current,
  }), [goals, selected, phase, preview, periodKey, replace, pendingRules, conference, pendingPodium, messages, draft, busy]);

  return <BoardContext.Provider value={value}>{children}</BoardContext.Provider>;
};

export const GoalsCenter: FC = () => {
  const board = useBoard();
  const { goals, selected, phase, preview, periodKey, replace, setPeriodKey, setReplace, busy, startCustom, startOverall, patchRow, approveWith, onChange } = board;
  const [manualOpen, setManualOpen] = useState(false);
  const [manualBusy, setManualBusy] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);
  const [clearPeriod, setClearPeriod] = useState('');
  const [clearListOpen, setClearListOpen] = useState(false);

  async function saveManual(payload: { title: string; channel: 'Ligação' | 'Chat' | 'E-mail'; periodKey: string; places: { userId: string; description: string }[] }) {
    setManualBusy(true);
    try {
      const data = await send('/api/goals/manual', 'POST', payload) as GoalsPayload;
      onChange({ ...data, canManage: goals.canManage, people: data.people ?? goals.people });
      window.dispatchEvent(new Event('unica-goals-saved'));
      setManualOpen(false);
      toast.success('Pódio manual salvo.');
    } catch {
      toast.error('Não foi possível salvar o pódio.');
    } finally {
      setManualBusy(false);
    }
  }

  const cards = [
    {
      id: 'overall' as const,
      title: 'Desempenho Geral',
      text: 'Avalie os resultados da equipe com base nos indicadores operacionais definidos pela plataforma. A pontuação considera as metas estabelecidas, os critérios aplicáveis e o desempenho individual dos colaboradores.',
      icon: Star,
      points: [
        'Indicadores selecionados conforme a categoria (Ligação, Chat ou E-mail).',
        'Pesos iguais entre os indicadores selecionados e aplicáveis.',
        'O não cumprimento de uma meta zera apenas a parcela correspondente.',
        'O pódio apresenta resultados por categoria e período de avaliação.',
      ],
    },
    {
      id: 'custom' as const,
      title: 'Critérios Personalizados',
      text: 'Crie avaliações próprias com indicadores, metas e regras que ainda não existem na plataforma. Defina critérios específicos para medir resultados sem depender dos indicadores operacionais tradicionais.',
      icon: Settings2,
      points: [
        'Descreva o indicador, a meta, a condição e o período desejado.',
        'Combine diferentes condições em uma mesma avaliação personalizada.',
        'A Central compara os resultados individuais com as regras definidas.',
        'Salve os critérios para reutilizar e gerar novos pódios personalizados.',
      ],
    },
    {
      id: 'manual' as const,
      title: 'Pódio Manual',
      text: 'Monte seu próprio pódio sem depender das avaliações automáticas do chatbot. Defina os critérios de classificação, escolha os colaboradores e personalize a apresentação dos resultados de cada categoria.',
      icon: Trophy,
      points: [
        'Crie pódios independentes para Ligação, Chat ou E-mail.',
        'Escolha manualmente os colaboradores que ocuparão cada posição.',
        'Defina o 1º, 2º e 3º lugar conforme sua avaliação da equipe.',
        'Adicione descrições personalizadas para explicar cada classificação.',
        'Personalize o título e a apresentação do pódio conforme o objetivo da avaliação.',
      ],
    },
  ];

  function onSelect(id: 'custom' | 'overall' | 'manual') {
    if (id === 'manual') {
      setManualOpen(true);
      return;
    }
    if (id === 'custom') {
      startCustom();
      return;
    }
    startOverall();
  }

  const manualPeriods = [...new Map((goals.podiums ?? []).filter((item) => item.mode === 'manual' && item.periodKey).map((item) => [item.periodKey, item.periodLabel || item.periodKey])).entries()]
    .sort((left, right) => right[0].localeCompare(left[0]));

  async function copyTemplate() {
    await refreshTeam();
    const template = buildGoalsAssistantTemplate(currentTeam());
    let copied = false;
    try {
      await navigator.clipboard.writeText(template);
      copied = true;
    } catch {
      const field = document.createElement('textarea');
      field.value = template;
      field.setAttribute('readonly', '');
      field.style.position = 'fixed';
      field.style.left = '-9999px';
      document.body.appendChild(field);
      field.select();
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
      field.remove();
    }
    if (copied) toast.success('modelo copiado');
    else toast.error('Não foi possível copiar o modelo.');
  }

  function openClear() {
    setClearPeriod(manualPeriods[0]?.[0] ?? '');
    setClearListOpen(false);
    setClearOpen(true);
  }

  async function clearManual() {
    if (!clearPeriod || clearBusy) return;
    setClearBusy(true);
    try {
      const data = await send('/api/goals/manual', 'POST', { action: 'clear', periodKey: clearPeriod }) as GoalsPayload;
      onChange({ ...data, canManage: goals.canManage, people: data.people ?? goals.people });
      window.dispatchEvent(new Event('unica-goals-saved'));
      setClearOpen(false);
      toast.success('Pódio limpo.');
    } catch {
      toast.error('Não foi possível apagar o pódio.');
    } finally {
      setClearBusy(false);
    }
  }

  return (
    <div className="grid gap-4">
      <section>
        <h3 className="flex items-center gap-2 text-[15px] font-semibold text-[#241B33]">
          <Trophy className="h-4 w-4 text-[#4600F3]" /> Escolha o modo da Central
        </h3>
        <p className="mt-0.5 text-[12.5px] text-[#8A7C98]">O modo orienta a interpretação. Você pode mudar de assunto no chat a qualquer momento.</p>
        <div className="mt-3 grid items-stretch gap-3 lg:grid-cols-[repeat(3,minmax(0,1fr))] lg:grid-rows-[auto_auto_1fr_auto]">
          {cards.map((card) => {
            const committed = card.id !== 'manual' && phase === 'idle' && selected.mode === card.id;
            const pending = (card.id === 'custom' && phase === 'custom') || (card.id === 'overall' && phase === 'overall');
            const Icon = card.icon;
            return (
              <article key={card.id} className={cn('relative flex h-full flex-col rounded-[22px] border bg-white p-4 shadow-[0_8px_22px_rgba(70,0,243,0.05)] lg:row-span-4 lg:grid lg:grid-rows-subgrid', committed || pending ? 'border-[#4600F3] ring-1 ring-[#4600F3]/20' : 'border-[#E5DDF8]')}>
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#EDE7FE] text-[#4600F3]"><Icon className="h-5 w-5" /></span>
                  <h4 className="min-w-0 flex-1 text-[15px] font-semibold text-[#241B33]">{card.title}</h4>
                  {card.id === 'overall' ? (
                    <button type="button" aria-label="Copiar modelo do assistente de metas" title="Copiar modelo" disabled={!goals.canManage} onClick={() => void copyTemplate()} className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#EDE7FE] text-[#4600F3] disabled:opacity-40">
                      <Copy className="h-5 w-5" />
                    </button>
                  ) : null}
                  {card.id === 'manual' ? (
                    <button type="button" aria-label="Apagar pódio manual" title="Apagar pódio" disabled={!goals.canManage} onClick={openClear} className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#EDE7FE] text-[#4600F3] disabled:opacity-40">
                      <Trash2 className="h-5 w-5" />
                    </button>
                  ) : null}
                </div>
                <p className="mt-1 text-[12.5px] leading-5 text-[#8A7C98]">{card.text}</p>
                <ul className="mt-3 grid flex-1 content-start gap-1.5 text-[12.5px] text-[#5C5168]">
                  {card.points.map((point) => (
                    <li key={point} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#4600F3]" />
                      {point}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  disabled={!goals.canManage}
                  onClick={() => onSelect(card.id)}
                  className={cn('mt-4 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition duration-200 hover:-translate-y-0.5 active:scale-[0.98]', committed ? 'bg-[#4600F3] text-white' : pending ? 'bg-[#EDE7FE] text-[#3600C2]' : 'border border-[#DDD4F5] text-[#3600C2] hover:bg-[#F8F6FF]')}
                >
                  {card.id === 'manual' ? <Plus className="h-3.5 w-3.5" /> : committed ? <Check className="h-3.5 w-3.5" /> : card.id === 'custom' ? <Pencil className="h-3.5 w-3.5" /> : <BarChart3 className="h-3.5 w-3.5" />}
                  {card.id === 'manual' ? 'Criar pódio' : committed ? 'Selecionado' : pending ? 'Definindo no chat' : 'Selecionar'}
                </button>
              </article>
            );
          })}
        </div>
        <ManualPodiumDialog open={manualOpen} busy={manualBusy} onClose={() => setManualOpen(false)} onSave={saveManual} />
        {clearOpen ? createPortal(
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#1b163a66] p-4" onClick={() => { if (!clearBusy) setClearOpen(false); }}>
            <div role="dialog" aria-modal="true" aria-labelledby="apagar-podio-manual" className="w-full max-w-[420px] rounded-[28px] bg-white px-6 pt-5 pb-6 shadow-[0_30px_80px_rgba(27,22,58,0.33)]" onClick={(event) => event.stopPropagation()}>
              <div className="flex items-center justify-between gap-3">
                <h2 id="apagar-podio-manual" className="flex items-center gap-2 text-[20px] font-medium text-[#241B33]"><Trash2 className="h-5 w-5 text-[#4600F3]" /> Apagar pódio manual</h2>
                <button type="button" aria-label="Fechar" disabled={clearBusy} onClick={() => setClearOpen(false)} className="grid h-8 w-8 place-items-center rounded-full text-[#8A7C98] hover:bg-[#F6F3FF] hover:text-[#4600F3]"><X className="h-4 w-4" /></button>
              </div>
              <p className="mt-3 text-[13px] leading-5 text-[#8A7C98]">Escolha o período. O pódio manual desse mês será apagado.</p>
              {manualPeriods.length ? (
                <div className="relative mt-4">
                  <p className="text-[13px] text-[#5C5168]">Período</p>
                  <button type="button" aria-haspopup="listbox" aria-expanded={clearListOpen} disabled={clearBusy} onClick={() => setClearListOpen((open) => !open)} className="mt-1.5 flex h-12 w-full items-center justify-between rounded-2xl border border-transparent bg-[#F4F3F8] px-4 text-left text-[15px] text-[#241B33] outline-none focus:border-[#4600F3] focus:bg-white">
                    <span>{manualPeriods.find(([key]) => key === clearPeriod)?.[1] || 'Escolha o período'}</span>
                    <ChevronDown className="h-4 w-4 text-[#8A7C98]" />
                  </button>
                  {clearListOpen ? (
                    <div role="listbox" aria-label="Período do pódio manual" className="absolute top-[calc(100%+8px)] right-0 left-0 z-10 max-h-[230px] overflow-auto rounded-[22px] bg-white p-2 shadow-[0_14px_40px_rgba(70,0,243,0.19)]">
                      {manualPeriods.map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          role="option"
                          aria-selected={clearPeriod === key}
                          onClick={() => { setClearPeriod(key); setClearListOpen(false); }}
                          className={cn('flex w-full items-center rounded-2xl px-3 py-2.5 text-left text-[15px] hover:bg-[#F8F6FF] hover:shadow-[0_6px_20px_rgba(70,0,243,0.15)]', clearPeriod === key ? 'bg-[#F4F0FE]' : '')}
                        >
                          <span className="min-w-0 flex-1 truncate text-[#241B33]">{label}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="mt-4 text-[13px] text-[#8A7C98]">Não há pódio manual para apagar.</p>
              )}
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" disabled={clearBusy} onClick={() => setClearOpen(false)} className="rounded-full px-4 py-3 text-[15px] font-medium text-[#8A7C98] hover:text-[#4600F3]">Cancelar</button>
                <button type="button" disabled={clearBusy || !clearPeriod} onClick={() => void clearManual()} className="inline-flex items-center rounded-full bg-[#4600F3] px-7 py-3.5 text-[15px] font-semibold text-white shadow-[0_8px_18px_rgba(70,0,243,0.27)] hover:bg-[#3600C2] disabled:opacity-40">Apagar pódio</button>
              </div>
            </div>
          </div>,
          document.body,
        ) : null}
      </section>

      {preview ? (
        <section className="rounded-[22px] border border-[#E5DDF8] bg-white p-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-[13px] text-[#5C5168]">Semana
              <input type="week" value={periodKey} onChange={(event) => setPeriodKey(event.target.value)} className="h-10 rounded-xl border border-[#DDD4F5] px-3" />
            </label>
            <label className="flex items-center gap-2 text-[13px] text-[#5C5168]">
              <input type="checkbox" checked={replace} onChange={(event) => setReplace(event.target.checked)} />
              Substituir apenas o pódio já aprovado desta semana
            </label>
          </div>
          {preview.warnings.map((warning) => <p key={warning} className="mt-2 text-[13px] text-[#A16207]">{warning}</p>)}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[13px]">
              <thead className="text-[#8A7C98]">
                <tr>
                  <th className="py-2 pr-3 font-medium">Colaborador</th>
                  <th className="py-2 pr-3 font-medium">Subsetor</th>
                  {METRICS.map(([id, label]) => <th key={id} className="py-2 pr-3 font-medium">{label}</th>)}
                  <th className="py-2 font-medium">Geral</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((row, index) => (
                  <tr key={`${row.sourceName}-${index}`} className="border-t border-[#EDE7FE]">
                    <td className="py-2 pr-3">
                      {row.userId ? row.name : (
                        <div className="grid gap-1">
                          <span className="text-[11px] text-[#A16207]">{row.sourceName}</span>
                          <select className="h-9 rounded-lg border border-[#DDD4F5] px-2" value={row.userId} onChange={(event) => {
                            const person = goals.people.find((item) => item.id === event.target.value);
                            const subsetor = person && ['Chat', 'E-mail', 'Ligação', 'Atendimento'].includes(person.funcao) ? person.funcao : (['Chat', 'E-mail', 'Ligação', 'Atendimento'].includes(person?.role ?? '') ? person?.role ?? '' : '');
                            patchRow(index, { userId: event.target.value, name: person?.name ?? '', subsetor });
                          }}>
                            <option value="">Escolher colaborador</option>
                            {(row.ambiguous.length > 0 ? row.ambiguous : goals.people).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                          </select>
                        </div>
                      )}
                    </td>
                    <td className="py-2 pr-3">{row.subsetor || '—'}</td>
                    {METRICS.map(([id]) => (
                      <td key={id} className={cn('py-2 pr-3', tone(row.states?.[id]))}>
                        <input
                          aria-label={id}
                          inputMode="decimal"
                          value={row.values[id] ?? ''}
                          onChange={(event) => {
                            const raw = event.target.value.replace(',', '.');
                            patchRow(index, { values: { ...row.values, [id]: raw === '' ? null : Number(raw) } });
                          }}
                          className="h-8 w-20 rounded-lg border border-[#DDD4F5] bg-transparent px-2"
                        />
                        {id !== 'transferidos' && row.goal[id]?.target != null ? <span className="block text-[11px] text-[#8A7C98]">meta {row.goal[id]?.target}</span> : null}
                      </td>
                    ))}
                    <td className="py-2">{row.overall ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" disabled={busy} onClick={() => void approveWith(board.lastReport)} className="mt-3 w-fit rounded-full bg-[#4600F3] px-4 py-2 text-[13px] font-semibold text-white">Aprovar importação</button>
        </section>
      ) : null}
    </div>
  );
};

const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function isoWeekDate(year: number, week: number) {
  const january = new Date(Date.UTC(year, 0, 1));
  const day = january.getUTCDay() || 7;
  const monday = new Date(january);
  monday.setUTCDate(january.getUTCDate() + (day <= 4 ? 1 - day : 8 - day) + (week - 1) * 7);
  return monday;
}

function monthBucket(periodKey: string) {
  const month = /^month:(\d{4})-(\d{2})$/.exec(periodKey);
  if (month) return `${month[1]}-${month[2]}`;
  const week = /^(\d{4})-W(\d{2})$/.exec(periodKey);
  if (week) {
    const date = isoWeekDate(Number(week[1]), Number(week[2]));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  }
  return '';
}

function monthTitle(bucket: string) {
  const [year, month] = bucket.split('-');
  const name = MONTH_NAMES[Number(month) - 1];
  if (!name || !year) return 'Selecione o mês';
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}/${year}`;
}

function ruleDirection(op: string) {
  if (op === 'lt' || op === 'lte') return 'Menor é melhor';
  if (op === 'between') return 'Faixa';
  if (op === 'eq') return 'Igual';
  return 'Maior é melhor';
}

function ruleTarget(rule: Rule) {
  if (rule.op === 'between') {
    const from = TIME_FIELDS.has(rule.indicator) ? minuteLabel(rule.value).replace(/ min$/, '') : String(rule.value);
    const to = rule.valueTo == null ? '' : TIME_FIELDS.has(rule.indicator) ? minuteLabel(rule.valueTo).replace(/ min$/, '') : String(rule.valueTo);
    return `${from} a ${to}`;
  }
  return TIME_FIELDS.has(rule.indicator) ? minuteLabel(rule.value).replace(/ min$/, '') : String(rule.value);
}

function goalMet(value: number | null | undefined, rule?: Rule, importGoal?: { target?: number | null; direction?: string }) {
  if (value === null || value === undefined) return null;
  if (rule) {
    if (rule.op === 'gt') return value > rule.value;
    if (rule.op === 'gte') return value >= rule.value;
    if (rule.op === 'lt') return value < rule.value;
    if (rule.op === 'lte') return value <= rule.value;
    if (rule.op === 'eq') return value === rule.value;
    if (rule.op === 'between') return value >= rule.value && value <= (rule.valueTo ?? rule.value);
  }
  if (importGoal?.target == null) return null;
  return importGoal.direction === 'lower' ? value <= importGoal.target : value >= importGoal.target;
}

function StatusText({ met }: { met: boolean | null }) {
  if (met === true) return <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#2F9E5F]"><span className="h-2 w-2 rounded-full bg-[#2F9E5F]" />Atingiu a meta</span>;
  if (met === false) return <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#C2410C]"><span className="h-2 w-2 rounded-full bg-[#E11D48]" />Não atingiu a meta</span>;
  return <span className="inline-flex items-center gap-1.5 text-[13px] text-[#8A7C98]"><span className="h-2 w-2 rounded-full bg-[#C4B5C8]" />Sem meta cadastrada</span>;
}

function indicatorTarget(field: string, target: number | null | undefined) {
  if (target == null) return '—';
  if (TIME_FIELDS.has(field)) return minuteLabel(target);
  if (field === 'resolvidos' || field === 'satisfacao') return `${target}%`;
  return String(target);
}

function IndicatorRows({ rows }: { rows: { field: string; name: string; value: number; met: boolean | null; target?: number | null }[] }) {
  return (
    <ul>
      {rows.map((item, index) => (
        <li
          key={item.field}
          className={cn(
            'grid min-h-[43px] items-center gap-x-6 gap-y-1 py-2.5 md:grid-cols-[minmax(0,1.35fr)_repeat(3,minmax(0,1fr))] md:py-0',
            index > 0 && 'border-t border-[#F4ECF8]',
          )}
        >
          <p className="text-[13.5px] font-semibold text-[#241B33]">{item.name}</p>
          <p className="text-[13px] text-[#241B33]"><span className="text-[#8A7C98]">Resultado </span><span className="font-medium">{ledgerText(item.field, item.value)}</span></p>
          <p className="text-[13px] text-[#241B33]"><span className="text-[#8A7C98]">Meta </span><span className="font-medium">{indicatorTarget(item.field, item.target)}</span></p>
          <StatusText met={item.met} />
        </li>
      ))}
    </ul>
  );
}

function goalIcon(indicator: string) {
  if (/transfer/.test(indicator)) return ArrowLeftRight;
  if (/primeira/.test(indicator)) return Timer;
  if (/espera/.test(indicator)) return Timer;
  if (/resolucao|duracao/.test(indicator)) return Clock;
  if (/satisfa/.test(indicator)) return Smile;
  if (/faltas/.test(indicator)) return User;
  if (/resolvid|atendid|perdid/.test(indicator)) return Ticket;
  return BarChart3;
}

function goalValueLabel(indicator: string, value: number | string) {
  const text = String(value);
  if (/primeira|resolucao|espera|duracao/.test(indicator) && !/min/i.test(text)) return `${text} min`;
  if (/satisfa/.test(indicator) && !text.includes('%')) return `${text}%`;
  return text;
}

function ReportBank({ goals, onClose }: { goals: GoalsPayload; onClose: () => void }) {
  const records = goals.ledger?.records ?? [];
  const bankPeriods = goals.bank?.periods ?? [];
  const buckets = [...new Set([
    ...bankPeriods.map((item) => item.key),
    ...records.map((record) => monthBucket(record.periodKey)),
    ...goals.templates.map((template) => monthBucket(template.periodKey || '')),
  ].filter(Boolean))].sort().reverse();
  const [selected, setSelected] = useState(buckets[0] ?? '');
  const [openId, setOpenId] = useState('');
  const [openGoal, setOpenGoal] = useState('');
  const [clearMode, setClearMode] = useState<'' | 'period' | 'all'>('');
  const [goalFilter, setGoalFilter] = useState<'Ligação' | 'desk'>('desk');
  useEffect(() => {
    document.documentElement.classList.add('unica-report-bank');
    return () => document.documentElement.classList.remove('unica-report-bank');
  }, []);
  const bankPeriod = bankPeriods.find((item) => item.key === selected);
  const periodIndex = buckets.findIndex((key) => key === selected);
  const periodLabel = bankPeriod?.label || (selected ? monthTitle(selected) : '');

  const periodRecords = records.filter((record) => monthBucket(record.periodKey) === selected);
  const shownTemplates = goals.templates.filter((template) => {
    const key = monthBucket(template.periodKey || '');
    if (selected) return key === selected || (!key && template.period !== 'week');
    return true;
  });
  const importGoals = goals.imports.filter((item) => monthBucket(item.periodKey) === selected);

  const identified = periodRecords.filter((record) => record.userId && !record.pending);
  const pending = bankPeriod?.pending.length
    ? periodRecords.filter((record) => bankPeriod.pending.some((item) => item.id === record.id || item.sourceName === record.sourceName))
    : periodRecords.filter((record) => !record.userId || record.pending);
  const peopleCards = (bankPeriod?.people.length
    ? bankPeriod.people.map((row) => ({
      person: goals.people.find((item) => item.id === row.userId) ?? { id: row.userId, name: row.name, funcao: '', role: '', aliases: [] as string[] },
      record: identified.find((record) => record.userId === row.userId),
      indicators: row.indicators,
      periodLabel: row.periodLabel,
      history: row.history,
    }))
    : [
      ...goals.people.map((person) => ({ person, record: identified.find((record) => record.userId === person.id), indicators: null as BankIndicator[] | null, periodLabel: '', history: [] as { at: string; values: LedgerValues }[] })).filter((item) => item.record),
      ...identified.filter((record) => !goals.people.some((person) => person.id === record.userId)).map((record) => ({
        person: { id: record.userId, name: record.name || record.sourceName, funcao: '', role: '', aliases: [] as string[] },
        record,
        indicators: null as BankIndicator[] | null,
        periodLabel: record.periodLabel,
        history: record.history,
      })),
    ]
  ).sort((left, right) => left.person.name.localeCompare(right.person.name, 'pt'));

  function metaFor(field: string) {
    const fromTemplate = shownTemplates.flatMap((template) => template.rules).find((rule) => rule.indicator === field);
    const fromImport = importGoals.flatMap((item) => item.goals).map((item) => item.goal)[0];
    const importRule = field === 'resolvidos' || field === 'primeira' || field === 'resolucao' || field === 'transferidos'
      ? fromImport?.[field as 'resolvidos' | 'primeira' | 'resolucao' | 'transferidos']
      : undefined;
    return { rule: fromTemplate, importGoal: importRule };
  }

  const managementGoals = [
    ...(bankPeriod?.goals.length
      ? bankPeriod.goals.map((goal, index) => ({
        key: `${goal.indicator}-${index}`,
        indicator: goal.indicator,
        name: goal.name,
        value: goalValueLabel(goal.indicator, goal.value),
        direction: ruleDirection(goal.op),
        period: goal.periodLabel || bankPeriod.label,
      }))
      : shownTemplates.flatMap((template) => template.rules.map((rule, index) => ({
        key: `${template.id}-${rule.indicator}-${index}`,
        indicator: rule.indicator,
        name: RULE_NAMES[rule.indicator] ?? rule.indicator,
        value: goalValueLabel(rule.indicator, ruleTarget(rule)),
        direction: ruleDirection(rule.op),
        period: template.periodLabel || bankPeriod?.label || (selected ? monthTitle(selected) : ''),
      })))),
    ...importGoals.flatMap((item) => item.goals.flatMap((entry) => LEDGER_FIELDS.map(([field, label]) => {
      const goal = (entry.goal as Record<string, { target?: number | null; direction?: string } | undefined>)[field];
      if (!goal || goal.target == null) return null;
      return {
        key: `${item.id}-${entry.subsetor}-${field}`,
        indicator: field,
        name: `${label}${entry.subsetor ? ` · ${entry.subsetor}` : ''}`,
        value: ledgerText(field, goal.target),
        direction: goal.direction === 'lower' ? 'Menor é melhor' : 'Maior é melhor',
        period: item.label || monthTitle(selected),
      };
    }))).filter((item): item is NonNullable<typeof item> => Boolean(item)),
  ];

  const bank = (
    <div className="fixed inset-0 z-[80] overflow-y-auto bg-white [scrollbar-width:thin] lg:pl-[104px]">
      <div className="mx-auto flex min-h-full w-full flex-col gap-5 px-4 py-5 sm:px-6 lg:px-8 xl:px-10">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-4xl font-bold tracking-tight text-gray-800">Banco dos relatórios</h3>
            <p className="mt-3 max-w-2xl text-base leading-7 text-gray-500">Metas da gestão e resultados por colaborador, separados por mês.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {buckets.length ? (
              <div className="inline-flex h-11 items-center gap-1 rounded-2xl bg-white px-2 text-base font-semibold text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
                <button type="button" aria-label="Período anterior" disabled={periodIndex <= 0} onClick={() => setSelected(buckets[periodIndex - 1])} className="grid h-8 w-8 place-items-center rounded-xl hover:text-blue-600 disabled:opacity-30"><ChevronLeft className="h-4 w-4" /></button>
                <span className="inline-flex items-center gap-1.5 px-1"><Calendar className="h-4 w-4 text-blue-600" /> {periodLabel}</span>
                <button type="button" aria-label="Período seguinte" disabled={periodIndex < 0 || periodIndex >= buckets.length - 1} onClick={() => setSelected(buckets[periodIndex + 1])} className="grid h-8 w-8 place-items-center rounded-xl hover:text-blue-600 disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button>
              </div>
            ) : null}
            <button type="button" onClick={() => setClearMode((value) => value ? '' : 'period')} className="inline-flex h-11 items-center gap-2 rounded-2xl bg-white px-4 text-base font-semibold text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600">
              <Trash2 className="h-3.5 w-3.5" /> Limpar
            </button>
            <button type="button" onClick={onClose} aria-label="Fechar banco dos relatórios" className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600">
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>
        {clearMode ? (
          <section className="rounded-[22px] border border-[#F3E0C8] bg-white px-5 py-4 text-[13px] text-[#5C5168]">
            <p className="font-semibold text-[#241B33]">Limpar banco de relatórios</p>
            <p className="mt-1">Esta ação apaga resultados gravados. Cadastros da Equipe e a estrutura das metas são preservados.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => setClearMode('period')} className={cn('inline-flex h-11 items-center rounded-2xl px-4 text-base font-semibold', clearMode === 'period' ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/25' : 'bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)]')}>Limpar {periodLabel || 'este período'}</button>
              <button type="button" onClick={() => setClearMode('all')} className={cn('inline-flex h-11 items-center rounded-2xl px-4 text-base font-semibold', clearMode === 'all' ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/25' : 'bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)]')}>Limpar banco completo</button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  void send('/api/goals/center', 'POST', clearMode === 'all' ? { action: 'clear', all: true } : { action: 'clear', periodKey: selected }).then((data) => {
                    window.dispatchEvent(new Event('unica-goals-saved'));
                    setClearMode('');
                    if (data?.kind === 'cleared' && clearMode === 'all') setSelected('');
                  });
                }}
                className="inline-flex h-11 items-center rounded-2xl bg-blue-600 px-4 text-base font-semibold text-white shadow-lg shadow-blue-500/25"
              >
                Confirmar {clearMode === 'all' ? 'limpeza completa' : `limpeza de ${periodLabel}`}
              </button>
              <button type="button" onClick={() => setClearMode('')} className="inline-flex h-11 items-center rounded-2xl bg-white px-4 text-base font-semibold text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600">Cancelar</button>
            </div>
          </section>
        ) : null}

        <section className="rounded-[22px] border border-[#E5DDF8] bg-white px-5 py-4 shadow-[0_8px_24px_rgba(70,0,243,0.04)]">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[#241B33]">
            <Trophy className="h-4 w-4 text-[#4600F3]" /> Legenda
          </div>
          <ul className="mt-3 flex flex-wrap items-center justify-between gap-x-8 gap-y-2 text-[13px] text-[#5C5168]">
            <li className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#22C55E]" /> Atingiu a meta</li>
            <li className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#EF4444]" /> Não atingiu a meta</li>
            <li className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#C4B5C8]" /> Sem meta cadastrada</li>
            <li className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" /> Aguardando identificação</li>
          </ul>
          <div className="mt-4 h-px bg-[#EDE7FE]" />
        </section>

        <section>
          <div className="mb-3 flex min-h-8 items-center gap-2">
            <h4 className="text-[16px] font-semibold text-[#241B33]">Metas definidas pela gestão</h4>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                title="Metas de Ligação"
                aria-label="Metas de Ligação"
                aria-pressed={goalFilter === 'Ligação'}
                onClick={() => setGoalFilter('Ligação')}
                className={cn('grid h-7 w-7 place-items-center rounded-full transition', goalFilter === 'Ligação' ? 'bg-[#4600F3] text-white' : 'border border-[#DDD4F5] bg-white text-[#4600F3] hover:bg-[#F8F6FF]')}
              >
                <Phone className="h-3.5 w-3.5" aria-hidden="true" strokeWidth={2} />
              </button>
              <button
                type="button"
                title="Metas de Chat e E-mail"
                aria-label="Metas de Chat e E-mail"
                aria-pressed={goalFilter === 'desk'}
                onClick={() => setGoalFilter('desk')}
                className={cn('grid h-7 w-7 place-items-center rounded-full transition', goalFilter === 'desk' ? 'bg-[#4600F3] text-white' : 'border border-[#DDD4F5] bg-white text-[#4600F3] hover:bg-[#F8F6FF]')}
              >
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" strokeWidth={2} />
              </button>
            </div>
          </div>
          {managementGoals.filter((goal) => {
            if (goal.indicator === 'faltas') return true;
            if (goalFilter === 'Ligação') return CALL_ONLY_FIELDS.has(goal.indicator);
            return TICKET_FIELDS.has(goal.indicator) || String(goal.indicator).startsWith('c:');
          }).length === 0 ? (
            <p className="rounded-[22px] border border-[#E5DDF8] bg-white px-5 py-6 text-[13px] text-[#8A7C98]">Nenhuma meta cadastrada para este período.</p>
          ) : (
            <ul className="grid gap-3">
              {managementGoals.filter((goal) => {
                if (goal.indicator === 'faltas') return true;
                if (goalFilter === 'Ligação') return CALL_ONLY_FIELDS.has(goal.indicator);
                return TICKET_FIELDS.has(goal.indicator) || String(goal.indicator).startsWith('c:');
              }).map((goal) => {
                const Icon = goalIcon(goal.indicator);
                const open = openGoal === goal.key;
                return (
                  <li key={goal.key} className="overflow-hidden rounded-[20px] border border-[#E5DDF8] bg-white shadow-[0_6px_18px_rgba(70,0,243,0.04)]">
                    <button type="button" onClick={() => setOpenGoal(open ? '' : goal.key)} className="flex w-full items-center gap-4 px-4 py-4 text-left sm:px-5">
                      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#EDE7FE] text-[#4600F3]"><Icon className="h-6 w-6" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold text-[#241B33]">{goal.name}</span>
                        <span className="mt-0.5 block truncate text-[13px] text-[#8A7C98]">Valor da meta: {goal.value} · Regra: {goal.direction} · Período de validade: {goal.period}</span>
                      </span>
                      <ChevronRight className={cn('h-5 w-5 shrink-0 text-[#C4B5C8] transition', open ? 'rotate-90' : '')} />
                    </button>
                    {open ? (
                      <div className="grid gap-1 border-t border-[#F3EAF8] px-5 py-4 text-[13px] text-[#5C5168] sm:grid-cols-3">
                        <p><span className="text-[#8A7C98]">Valor da meta</span><br /><span className="font-medium text-[#241B33]">{goal.value}</span></p>
                        <p><span className="text-[#8A7C98]">Regra</span><br /><span className="font-medium text-[#241B33]">{goal.direction}</span></p>
                        <p><span className="text-[#8A7C98]">Período de validade</span><br /><span className="font-medium text-[#241B33]">{goal.period}</span></p>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
          {(bankPeriod?.notes ?? []).filter((note) => {
            const channels = note.channels ?? [];
            if (!channels.length) return true;
            if (goalFilter === 'Ligação') return channels.includes('Ligação');
            return channels.includes('Chat') || channels.includes('E-mail');
          }).length ? (
            <div className="mt-4 rounded-[20px] border border-[#E5DDF8] bg-white px-4 py-4 sm:px-5">
              <p className="text-[14px] font-semibold text-[#241B33]">Observações e regras de avaliação</p>
              <p className="mt-1 text-[12.5px] leading-5 text-[#8A7C98]">Interpretadas pelo chat da Central. Regras obrigatórias entram no cálculo antes da pontuação.</p>
              <ul className="mt-3 grid gap-2">
                {(bankPeriod?.notes ?? []).filter((note) => {
                  const channels = note.channels ?? [];
                  if (!channels.length) return true;
                  if (goalFilter === 'Ligação') return channels.includes('Ligação');
                  return channels.includes('Chat') || channels.includes('E-mail');
                }).map((note) => (
                  <li key={note.id} className="rounded-2xl border border-[#F3EAF8] px-3 py-3">
                    <p className="text-[11px] font-semibold tracking-wide text-[#4600F3]">{note.kind === 'rule' ? 'Regra obrigatória' : 'Observação'}{note.effect === 'zero_on_faltas' ? ' · zera todas as metas' : ''}{(note.channels ?? []).length ? ` · ${(note.channels ?? []).join(', ')}` : ''}</p>
                    <p className="mt-1 text-[13px] leading-5 text-[#241B33]">{note.text}</p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>

        <section className="pb-8">
          <div className="mb-3">
            <h4 className="text-lg font-bold text-gray-800">Resultados individuais</h4>
          </div>
          {peopleCards.length === 0 && pending.length === 0 ? <p className="rounded-[26px] bg-white px-6 py-6 text-[15px] text-[#8A7C98] shadow-[0_8px_24px_rgba(70,0,243,0.04)]">Nenhum resultado armazenado neste período.</p> : null}
          <div className="grid gap-5">
          {peopleCards.map(({ person, record, indicators, periodLabel, history }) => {
            const open = openId === (record?.id || person.id);
            const shownHistory = history?.length ? history : record?.history ?? [];
            const rows = ((indicators ?? LEDGER_FIELDS.map(([field, label]) => {
              const value = record?.values[field];
              if (value === null || value === undefined) return null;
              if (!fieldForPerson(field, person.funcao)) return null;
              const meta = metaFor(field);
              return { field, name: label, value, met: goalMet(value, meta.rule, meta.importGoal), target: meta.rule ? meta.rule.value : meta.importGoal?.target, op: meta.rule?.op ?? '' };
            }).filter(Boolean) as BankIndicator[])).filter((item) => fieldForPerson(item.field, person.funcao));
            return (
              <article key={person.id} className="overflow-hidden rounded-[26px] bg-white shadow-[0_8px_28px_rgba(70,0,243,0.045)]">
                <button type="button" onClick={() => setOpenId(open ? '' : (record?.id || person.id))} className="flex min-h-[84px] w-full items-center gap-4 px-5 py-3 text-left sm:px-6">
                  <span className="grid h-[68px] w-[68px] shrink-0 place-items-center rounded-full bg-[#EDE7FE] text-[#4600F3]"><User className="h-8 w-8" strokeWidth={1.75} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold leading-tight text-[#241B33]">{person.name}</span>
                    <span className="mt-0.5 block text-[13px] text-[#8A7C98]">{person.funcao || person.role} · {periodLabel || record?.periodLabel || bankPeriod?.label || (selected ? monthTitle(selected) : '')}</span>
                  </span>
                  {open ? <ChevronUp className="h-5 w-5 shrink-0 text-[#C4B5C8] transition-transform duration-300" /> : <ChevronDown className="h-5 w-5 shrink-0 text-[#C4B5C8] transition-transform duration-300" />}
                </button>
                <div className={cn('grid transition-[grid-template-rows] duration-300 ease-out', open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
                  <div className="overflow-hidden">
                    {(record || indicators?.length) ? (
                      <div className="px-5 pb-5 sm:px-6 sm:pl-[112px]">
                        <IndicatorRows rows={rows} />
                        {shownHistory.length ? (
                          <details className="mt-4">
                            <summary className="cursor-pointer text-[13px] font-medium text-[#3600C2]">Histórico de atualizações</summary>
                            <ul className="mt-2 grid gap-2">
                              {shownHistory.map((item, index) => (
                                <li key={`${item.at}-${index}`} className="text-[13px] text-[#8A7C98]">
                                  <p className="font-medium text-[#5C5168]">{clock(item.at) || `Versão ${index + 1}`}</p>
                                  <p>{LEDGER_FIELDS.filter(([field]) => item.values[field] !== null && item.values[field] !== undefined).map(([field, label]) => `${label}: ${ledgerText(field, item.values[field] ?? null)}`).join(' · ') || 'Sem indicadores nesta versão.'}</p>
                                </li>
                              ))}
                            </ul>
                          </details>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
          {pending.map((record) => {
            const open = openId === record.id;
            const rows = LEDGER_FIELDS.map(([field, label]) => {
              const value = record.values[field];
              if (value === null || value === undefined) return null;
              return { field, name: label, value, met: null as boolean | null, target: null as number | null };
            }).filter(Boolean) as { field: string; name: string; value: number; met: boolean | null; target?: number | null }[];
            return (
              <article key={record.id} className="overflow-hidden rounded-[26px] bg-white shadow-[0_8px_28px_rgba(70,0,243,0.045)]">
                <button type="button" onClick={() => setOpenId(open ? '' : record.id)} className="flex min-h-[84px] w-full items-center gap-4 px-5 py-3 text-left sm:px-6">
                  <span className="grid h-[68px] w-[68px] shrink-0 place-items-center rounded-full bg-[#EDE7FE] text-[#4600F3]"><User className="h-8 w-8" strokeWidth={1.75} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold leading-tight text-[#241B33]">{record.sourceName || record.name}</span>
                    <span className="mt-0.5 inline-flex items-center gap-1.5 text-[13px] font-medium text-[#B45309]"><span className="h-2 w-2 rounded-full bg-[#F59E0B]" />Aguardando identificação</span>
                  </span>
                  {open ? <ChevronUp className="h-5 w-5 shrink-0 text-[#C4B5C8] transition-transform duration-300" /> : <ChevronDown className="h-5 w-5 shrink-0 text-[#C4B5C8] transition-transform duration-300" />}
                </button>
                <div className={cn('grid transition-[grid-template-rows] duration-300 ease-out', open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
                  <div className="overflow-hidden">
                    <div className="px-5 pb-5 sm:px-6 sm:pl-[112px]">
                      <p className="mb-3 text-[14px] leading-5 text-[#A16207]">{record.note || 'Este nome ainda não foi vinculado a um cadastro da Equipe. Nenhum colaborador novo foi criado.'}</p>
                      <IndicatorRows rows={rows} />
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
          </div>
        </section>
      </div>
    </div>
  );

  return typeof document === 'undefined' ? bank : createPortal(bank, document.body);
}

export const GoalsAssistant: FC<{ startWide?: boolean; onClose?: () => void }> = ({ onClose }) => {
  const board = useBoard();
  const { goals, messages, draft, setDraft, busy, talk, phase, pendingRules, setPendingRules, conference, pendingPodium, confirmPodium, saveTemplate, cancelProposal } = board;
  const thread = useRef<HTMLDivElement>(null);
  const [bankOpen, setBankOpen] = useState(false);

  useEffect(() => {
    thread.current?.scrollTo({ top: thread.current.scrollHeight });
  }, [messages, phase, pendingRules, conference]);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void talk(draft);
  }

  return (
    <aside className="fixed top-3 right-3 bottom-3 left-3 z-[70] flex min-h-0 flex-col overflow-hidden rounded-[22px] border border-gray-100 bg-white shadow-[0_16px_40px_rgba(15,23,42,0.12)] lg:left-[104px]">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-100 px-3 py-3">
        <h3 className="flex min-w-0 items-center gap-2 text-base font-semibold text-gray-800">
          <Sparkles className="h-4 w-4 shrink-0 text-blue-600" /> <span className="truncate">Fale com o assistente de metas</span>
        </h3>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" aria-label="Abrir banco de dados dos relatórios" title="Banco de dados" onClick={() => setBankOpen(true)} className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600">
            <FileText className="h-4 w-4" />
          </button>
          <button type="button" aria-label="Fechar assistente" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
      {bankOpen ? <ReportBank goals={goals} onClose={() => setBankOpen(false)} /> : null}
      <div ref={thread} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3 [scrollbar-width:thin]">
        {messages.map((message) => (
          <div key={message.id} className={cn('flex gap-2', message.from === 'user' ? 'justify-end' : 'items-start')}>
            {message.from === 'bot' ? <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#EDE7FE] text-[#4600F3]"><Bot className="h-4 w-4" /></span> : null}
            <p className={cn('max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-[13px] leading-5', message.from === 'bot' ? 'bg-[#F4F0FE] text-[#3C3148]' : 'bg-[#4600F3] text-white')}>{message.text}</p>
          </div>
        ))}
        {pendingPodium ? (
          <div className="grid gap-2 rounded-xl border border-[#DDD4F5] bg-[#F8F6FF] p-2">
            <p className="text-[12px] font-semibold text-[#4A1C73]">Só o pódio. As metas não mudam.</p>
            <p className="text-[12.5px] text-[#5C5168]">Critério: {pendingPodium.mode === 'overall' ? 'Desempenho geral' : METRICS.find((item) => item[0] === pendingPodium.indicator)?.[1] ?? pendingPodium.indicator}</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => void confirmPodium()} className="inline-flex h-11 items-center justify-center rounded-2xl bg-blue-600 px-4 text-base font-semibold text-white shadow-lg shadow-blue-500/25 disabled:opacity-40">Confirmar pódio</button>
              <button type="button" disabled={busy} onClick={cancelProposal} className="inline-flex h-11 items-center justify-center rounded-2xl bg-white px-4 text-base font-semibold text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600">Cancelar</button>
            </div>
          </div>
        ) : null}
        {phase === 'custom' && !pendingRules && !conference ? (
          <div className="grid gap-1.5">
            {[
              'Meta personalizada: primeira resposta no máximo 5 minutos e TMA no máximo 8 minutos em janeiro de 2027.',
              'Índice de qualidade no atendimento pelo menos 90% em janeiro de 2027.',
            ].map((example) => (
              <button key={example} type="button" onClick={() => void talk(example)} className="rounded-xl border border-[#DDD4F5] px-3 py-2 text-left text-[12.5px] text-[#3600C2] hover:bg-[#F8F6FF]">
                {example}
              </button>
            ))}
          </div>
        ) : null}
        {conference ? (
          <div className="grid gap-2 rounded-xl border border-[#DDD4F5] bg-[#F8F6FF] p-2">
            <p className="text-[12px] font-semibold text-[#4A1C73]">Resumo do que foi registrado. O pódio não foi alterado.</p>
            {conference.period?.label ? <p className="text-[12px] text-[#5C5168]">Período: {conference.period.label}</p> : null}
            {conference.goals.length ? (
              <>
                <p className="text-[12px] font-medium text-[#4A1C73]">Metas da gestão — {conference.period.label}</p>
                <p className="text-[11px] text-[#8A7C98]">Indicador | Valor | Regra | Período</p>
                <ul className="grid gap-1 text-[12.5px] leading-5 break-words text-[#5C5168]">
                  {conference.goals.map((goal, index) => (
                    <li key={`${goal.indicator}-${index}`}>{ruleConference(goal, conference.period.label)}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {conference.overall?.scores?.length ? (
              <>
                <p className="text-[12px] font-medium text-[#4A1C73]">Desempenho geral</p>
                <p className="text-[11px] text-[#8A7C98]">
                  Incluídos: {(conference.overall.selected ?? []).map((id) => OVERALL_OPTIONS.find((item) => item.id === id)?.label ?? id).join(', ') || 'indicadores selecionados'}.
                  {(conference.overall.excluded ?? []).length ? ` Fora: ${(conference.overall.excluded ?? []).map((id) => OVERALL_OPTIONS.find((item) => item.id === id)?.label ?? id).join(', ')}.` : ''}
                  {' '}Pesos iguais.
                </p>
                <ul className="grid gap-1 text-[12.5px] leading-5 break-words text-[#5C5168]">
                  {conference.overall.scores.map((item) => (
                    <li key={item.userId}>
                      {item.place}º {item.name}: {item.score}%
                      {item.parts ? ` — ${Object.values(item.parts).map((part) => (typeof part === 'number' ? String(part) : `${part.name}: ${part.value ?? '—'} → ${part.contribution}%${part.eligible === false && part.reason ? ` (${part.reason})` : ''}`)).join('; ')}` : ''}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {conference.notes?.length ? (
              <>
                <p className="text-[12px] font-medium text-[#4A1C73]">Observações e regras de avaliação</p>
                <ul className="grid gap-1 text-[12.5px] leading-5 break-words text-[#5C5168]">
                  {conference.notes.map((note) => (
                    <li key={note.id}>{note.kind === 'rule' ? 'Regra' : 'Observação'}: {note.text}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {conference.people.length ? (
              <>
                <p className="text-[12px] font-medium text-[#4A1C73]">Resultados individuais</p>
                <ul className="grid gap-2 text-[12.5px] leading-5 break-words text-[#5C5168]">
                  {conference.people.map((person) => (
                    <li key={person.userId || person.sourceName}>
                      <p className="font-medium text-[#241B33]">{person.name}{person.identified ? ' — cadastro da Equipe' : ' — aguardando identificação'}</p>
                      {person.results.map((item) => (
                        <p key={item.indicator}>{item.name}: {item.value}{item.unit} — {item.status}</p>
                      ))}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            <p className="text-[12px] text-[#8A7C98]">O pódio permanece como está.</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => void saveTemplate()} className="inline-flex h-11 items-center justify-center rounded-2xl bg-blue-600 px-4 text-base font-semibold text-white shadow-lg shadow-blue-500/25 disabled:opacity-40">Confirmar metas</button>
              <button type="button" disabled={busy} onClick={cancelProposal} className="inline-flex h-11 items-center justify-center rounded-2xl bg-white px-4 text-base font-semibold text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600">Cancelar</button>
            </div>
          </div>
        ) : pendingRules ? (
          <div className="grid gap-2 rounded-xl border border-[#DDD4F5] bg-[#F8F6FF] p-2">
            <p className="text-[12px] font-semibold text-[#4A1C73]">Conferência. Nada foi salvo e o pódio não foi alterado.</p>
            {pendingRules.rules.length ? (
              <>
                <p className="text-[12px] font-medium text-[#4A1C73]">Metas da gestão — {pendingRules.periodLabel || 'período indefinido'}</p>
                <p className="text-[11px] text-[#8A7C98]">Indicador | Valor | Regra | Período</p>
                <ul className="grid gap-1 text-[12.5px] leading-5 break-words text-[#5C5168]">
                  {pendingRules.rules.map((rule, index) => (
                    <li key={`${rule.indicator}-${index}`}>{ruleConference(rule, pendingRules.periodLabel)}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {(pendingRules.comparisons?.length || pendingRules.rows?.length) ? (
              <>
                <p className="text-[12px] font-medium text-[#4A1C73]">Resultados individuais</p>
                <ul className="grid gap-2 text-[12.5px] leading-5 break-words text-[#5C5168]">
                  {pendingRules.comparisons?.length
                    ? pendingRules.comparisons.map((person) => (
                      <li key={person.userId || person.sourceName || person.name}>
                        <p className="font-medium text-[#241B33]">{person.name || person.sourceName}{person.userId ? ' — cadastro da Equipe' : ''}</p>
                        {person.indicators.filter((item) => item.value !== null).map((item) => (
                          <p key={item.indicator}>{ruleConference({ indicator: item.indicator, op: item.op, value: item.value ?? 0 }, item.met === true ? 'Atingiu' : item.met === false ? 'Não atingiu' : 'Sem meta')}</p>
                        ))}
                      </li>
                    ))
                    : (pendingRules.rows ?? []).map((person) => (
                      <li key={person.userId || person.sourceName}>
                        <p className="font-medium text-[#241B33]">{person.name || person.sourceName}{person.userId ? ' — cadastro da Equipe' : ''}</p>
                        {Object.entries(person.values).filter(([, value]) => value !== null && value !== undefined).map(([field, value]) => (
                          <p key={field}>{RULE_NAMES[field] ?? field}: {String(value)}</p>
                        ))}
                      </li>
                    ))}
                </ul>
              </>
            ) : null}
            <p className="text-[12px] text-[#8A7C98]">{pendingRules.sourceText || pendingRules.rows?.length ? 'O pódio permanece como está.' : pendingRules.combine === 'any' ? 'Basta uma condição.' : 'Todas as condições são obrigatórias.'}{pendingRules.subsetor ? ` Subsetor ${pendingRules.subsetor}.` : ''}</p>
            {pendingRules.sourceText || pendingRules.rows?.length ? null : (
              <input value={pendingRules.name} onChange={(event) => setPendingRules({ ...pendingRules, name: event.target.value })} placeholder="Nome do pódio" className="h-9 w-full rounded-lg border border-[#DDD4F5] bg-white px-2 text-[13px]" />
            )}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => void saveTemplate()} className="inline-flex h-11 items-center justify-center rounded-2xl bg-blue-600 px-4 text-base font-semibold text-white shadow-lg shadow-blue-500/25 disabled:opacity-40">Confirmar metas</button>
              <button type="button" disabled={busy} onClick={cancelProposal} className="inline-flex h-11 items-center justify-center rounded-2xl bg-white px-4 text-base font-semibold text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600">Cancelar</button>
            </div>
          </div>
        ) : null}
      </div>
      <form onSubmit={onSubmit} className="shrink-0 border-t border-[#F3EAF8] p-3">
        <div className="flex items-end gap-2 rounded-2xl border border-[#DDD4F5] bg-[#F8F6FF] px-3 py-2">
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Digite aqui"
            rows={5}
            className="min-h-[72px] max-h-40 flex-1 resize-none bg-transparent text-[13px] outline-none"
          />
          <button type="submit" disabled={busy || !draft.trim()} aria-label="Enviar" className="grid h-11 w-11 place-items-center rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-500/25 disabled:opacity-40"><Send className="h-4 w-4" /></button>
        </div>
      </form>
    </aside>
  );
};
