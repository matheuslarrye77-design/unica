import { type FC, type FocusEvent, type FormEvent, useEffect, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { ACTIVITY_ASSIGNEES, CHANNEL_LABEL, PRIORITY_LABEL, missionChannels, type Activity, type ActivityDraft, type ActivityPriority, type ActivityStatus, type MissionChannel } from '@/data/activities';
import { pasteFieldText } from '@/lib/fieldPaste';
import { isLeader } from '@/lib/institution';
import { actor } from '@/lib/session';
import { cn } from '@/lib/utils';

const priorities: ActivityPriority[] = ['high', 'medium', 'low'];

function defaultAssignee() {
  const name = actor().name;
  return ACTIVITY_ASSIGNEES.includes(name) ? name : ACTIVITY_ASSIGNEES[0];
}

export const ActivityDialog: FC<{
  open: boolean;
  mode: 'create' | 'edit';
  activity: Activity | null;
  status: ActivityStatus;
  categories: string[];
  leadership?: boolean;
  canMission?: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (draft: ActivityDraft) => void;
}> = ({ open, mode, activity, status, categories, leadership = false, canMission = isLeader(actor()), onOpenChange, onSubmit }) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assignee, setAssignee] = useState(defaultAssignee);
  const [priority, setPriority] = useState<ActivityPriority>('high');
  const [category, setCategory] = useState(categories[0] ?? 'Geral');
  const [dueDate, setDueDate] = useState('');
  const [channels, setChannels] = useState<MissionChannel[]>(['chat']);
  const [missionMode, setMissionMode] = useState(false);
  const [error, setError] = useState('');
  const [grown, setGrown] = useState<'title' | 'desc' | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const scrollTimer = useRef<number | undefined>(undefined);

  const activityId = activity?.id ?? '';
  useEffect(() => {
    if (!open) return;
    setTitle(activity?.title ?? '');
    setDescription(activity?.description ?? '');
    setAssignee(activity?.assignee ?? defaultAssignee());
    setPriority(activity?.priority ?? 'high');
    setCategory(activity?.category ?? categories[0] ?? 'Geral');
    setDueDate(activity?.dueDate ?? '');
    setChannels(activity ? (missionChannels(activity).length ? missionChannels(activity) : ['chat']) : ['chat']);
    setMissionMode(canMission && (leadership || activity?.origin === 'leadership'));
    setError('');
    setGrown(null);
    // A lista de categorias e o quadro atualizam em segundo plano; isso não pode apagar o que já foi digitado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activityId, mode, leadership, canMission]);

  useEffect(() => () => window.clearTimeout(scrollTimer.current), []);

  function revealField(event: FocusEvent<HTMLTextAreaElement>) {
    const node = event.currentTarget;
    window.setTimeout(() => node.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 340);
  }

  function toggleChannel(item: MissionChannel) {
    setChannels((current) => current.includes(item) ? current.filter((channel) => channel !== item) : [...current, item]);
  }

  function toggleMission() {
    setMissionMode((current) => {
      const next = !current;
      const body = bodyRef.current;
      window.clearTimeout(scrollTimer.current);
      if (body) {
        scrollTimer.current = window.setTimeout(() => {
          body.scrollTo({ top: next ? body.scrollHeight : 0, behavior: 'smooth' });
        }, next ? 360 : 0);
      }
      return next;
    });
    setError('');
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) {
      setError('Informe o título da atividade.');
      return;
    }
    const asMission = canMission && missionMode;
    if (asMission && channels.length === 0) {
      setError('Escolha quem vê a missão.');
      return;
    }
    const audience = asMission ? channels : [];
    onSubmit({
      title,
      description,
      assignee,
      priority,
      category: asMission ? audience.map((item) => CHANNEL_LABEL[item]).join(', ') : (category || 'Pessoal'),
      source: asMission ? 'Missão da liderança' : (activity?.source || 'Pessoal'),
      origin: asMission ? 'leadership' : 'mine',
      channel: audience[0] ?? null,
      channels: audience.length ? audience : null,
      dueDate: dueDate || null,
      status: activity?.status ?? status,
    });
  }

  const legend = 'mt-3 mb-[5px] block text-[11.5px] font-bold tracking-[0.06em] text-[#8a85a0] uppercase';
  const missionLabel = missionMode ? 'Remover missão' : 'Transformar em missão';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        overlayClassName="bg-slate-900/25 backdrop-blur-md"
        className="flex h-[min(490px,calc(100vh-32px))] min-h-[420px] w-full max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden rounded-[28px] border-0 p-0 shadow-[0_30px_70px_-20px_rgba(31,27,46,0.45),0_0_0_1px_#e8e4f4] sm:max-w-[520px]"
      >
        <div className="relative shrink-0 px-[26px] pt-5 pb-1">
          <DialogTitle className="text-[21px] font-bold tracking-[-0.015em] text-[#1f1b2e]">{mode === 'create' ? 'Nova atividade' : 'Editar atividade'}</DialogTitle>
          <DialogDescription className="mt-1 text-[13.5px] text-[#6b6682]">
            {mode === 'create' ? 'Preencha os dados da atividade.' : 'Atualize os dados desta atividade.'}
          </DialogDescription>
          <button type="button" aria-label="Fechar" onClick={() => onOpenChange(false)} className="absolute top-4 right-4 grid h-8 w-8 place-items-center rounded-full text-xl text-[#8a85a0] hover:bg-[#f6f3ff] hover:text-[#6644e0]">×</button>
        </div>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div ref={bodyRef} className="activity-sheet min-h-0 flex-1 overflow-y-auto px-[26px] pt-0.5 pb-2">
            <label className={`${legend} !mt-3.5`} htmlFor="atividade-titulo">Título</label>
            <textarea id="atividade-titulo" className={cn('activity-field activity-title', grown === 'title' && 'is-open')} maxLength={150} value={title} placeholder="Digite o título da atividade…" onChange={(event) => setTitle(event.target.value)} onFocus={(event) => { setGrown('title'); revealField(event); }} onBlur={() => setGrown(null)} />
            {error ? <p className="mt-1 text-sm text-destructive">{error}</p> : null}

            <label className={legend} htmlFor="atividade-descricao">Descrição</label>
            <textarea id="atividade-descricao" className={cn('activity-field activity-desc', grown === 'desc' && 'is-open')} maxLength={1000} value={description} placeholder="Escreva uma descrição…" onChange={(event) => setDescription(event.target.value)} onPaste={(event) => { pasteFieldText(event); }} onFocus={(event) => { setGrown('desc'); revealField(event); }} onBlur={() => setGrown(null)} />

            <span className={legend}>Prioridade</span>
            <div className="flex min-h-[46px] items-center gap-1.5" role="group" aria-label="Prioridade">
              {priorities.map((item) => {
                const dot = item === 'high' ? '#e5484d' : item === 'medium' ? '#f5a524' : '#2fb37c';
                const on = priority === item;
                return (
                  <button key={item} type="button" aria-pressed={on} onClick={() => setPriority(item)} className={`choice-chip flex items-center justify-center gap-1.5 rounded-[11px] text-[13px] outline-none ${on ? 'border-transparent bg-[#6644e0] text-white shadow-[0_6px_14px_-6px_rgba(102,68,224,0.7)]' : 'border border-[#e8e4f4] bg-white text-[#4a4560]'}`}>
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: on ? '#fff' : dot }} />
                    {PRIORITY_LABEL[item]}
                  </button>
                );
              })}
            </div>

            <span className={legend}>Prazo</span>
            <label className="relative flex h-11 cursor-pointer items-center rounded-[14px] border-[1.5px] border-transparent bg-[#f6f5fa] px-3.5 focus-within:border-[#9b82ff] focus-within:bg-white">
              <input id="atividade-prazo" type="date" value={dueDate} aria-label="Prazo" onChange={(event) => setDueDate(event.target.value)} onClick={(event) => { try { event.currentTarget.showPicker(); } catch { /* o navegador abre o calendário nativo */ } }} className="h-full w-full cursor-pointer border-0 bg-transparent pr-8 text-sm text-[#1f1b2e] outline-none [&::-webkit-calendar-picker-indicator]:pointer-events-none [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:h-0 [&::-webkit-calendar-picker-indicator]:w-0 [&::-webkit-calendar-picker-indicator]:opacity-0" />
              <Calendar className="pointer-events-none absolute top-1/2 right-3.5 h-[18px] w-[18px] -translate-y-1/2 text-[#6644e0]" />
            </label>

            <div className={cn('activity-mission', missionMode && 'open')} aria-hidden={!missionMode}>
              <div>
                <div className="pt-0.5 pb-1">
                  <span className={legend}>Quem vê a missão</span>
                  <div className="flex min-h-[46px] items-center gap-1.5" role="group" aria-label="Quem vê a missão">
                    {(Object.keys(CHANNEL_LABEL) as MissionChannel[]).map((item) => {
                      const on = channels.includes(item);
                      return (
                        <button key={item} type="button" tabIndex={missionMode ? 0 : -1} aria-pressed={on} onClick={() => toggleChannel(item)} className={`choice-chip flex items-center justify-center gap-1.5 rounded-[11px] text-[13px] outline-none ${on ? 'border-transparent bg-[#6644e0] text-white shadow-[0_6px_14px_-6px_rgba(102,68,224,0.7)]' : 'border border-[#e8e4f4] bg-white text-[#4a4560]'}`}>
                          {CHANNEL_LABEL[item]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5 border-t border-[#e8e4f4] bg-white px-[26px] pt-3.5 pb-[18px]">
            <button type="button" onClick={() => onOpenChange(false)} className="h-11 rounded-full px-[18px] text-sm font-semibold text-[#4a4560] hover:bg-[#f6f3ff] hover:text-[#4f33b8]">Cancelar</button>
            <span className="flex-1" />
            {canMission ? <div className="group relative">
              <button type="button" aria-pressed={missionMode} aria-label={missionLabel} onClick={toggleMission} className={cn('grid h-11 w-11 place-items-center rounded-full', missionMode ? 'bg-[#6644e0] text-white shadow-[0_8px_18px_-8px_rgba(102,68,224,0.8)]' : 'bg-white text-[#6b6682] shadow-[5px_5px_12px_#d8d2ee,-4px_-4px_10px_#fff,0_0_0_1px_#e8e4f4] hover:text-[#6644e0]')}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <circle cx="12" cy="12" r="5" />
                  <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
                </svg>
              </button>
              <div role="tooltip" className="pointer-events-none invisible absolute right-[-4px] bottom-[calc(100%+12px)] z-20 w-max max-w-[min(240px,70vw)] translate-y-1.5 rounded-xl bg-[#1f1b2e] px-3 py-2 text-[12.5px] leading-snug font-semibold text-white opacity-0 transition duration-150 group-hover:visible group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100">
                {missionLabel}
                <span className="absolute top-full right-3.5 border-[6px] border-transparent border-t-[#1f1b2e]" />
              </div>
            </div> : null}
            <button type="submit" className="h-11 rounded-full bg-[#6644e0] px-6 text-[14.5px] font-bold text-white shadow-[0_10px_20px_-10px_rgba(102,68,224,0.8)] hover:bg-[#4f33b8]">{mode === 'create' ? 'Criar atividade' : 'Salvar'}</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};
