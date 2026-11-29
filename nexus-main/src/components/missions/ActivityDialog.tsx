import { type FC, type FormEvent, useEffect, useRef, useState } from 'react';
import { Calendar, ChevronDown } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ACTIVITY_ASSIGNEES, CHANNEL_LABEL, PRIORITY_LABEL, missionChannels, type Activity, type ActivityDraft, type ActivityPriority, type ActivityStatus, type MissionChannel } from '@/data/activities';

const priorities: ActivityPriority[] = ['high', 'medium', 'low'];

export const ActivityDialog: FC<{
  open: boolean;
  mode: 'create' | 'edit';
  activity: Activity | null;
  status: ActivityStatus;
  categories: string[];
  leadership?: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (draft: ActivityDraft) => void;
}> = ({ open, mode, activity, status, categories, leadership = false, onOpenChange, onSubmit }) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assignee, setAssignee] = useState(ACTIVITY_ASSIGNEES[0]);
  const [priority, setPriority] = useState<ActivityPriority>('medium');
  const [category, setCategory] = useState(categories[0] ?? 'Geral');
  const [dueDate, setDueDate] = useState('');
  const [channels, setChannels] = useState<MissionChannel[]>(['chat']);
  const [missionMode, setMissionMode] = useState(false);
  const [error, setError] = useState('');
  const [assigneeOpen, setAssigneeOpen] = useState(false);
  const assigneeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(activity?.title ?? '');
    setDescription(activity?.description ?? '');
    setAssignee(activity?.assignee ?? ACTIVITY_ASSIGNEES[0]);
    setPriority(activity?.priority ?? 'medium');
    setCategory(activity?.category ?? categories[0] ?? 'Geral');
    setDueDate(activity?.dueDate ?? '');
    setChannels(activity ? (missionChannels(activity).length ? missionChannels(activity) : ['chat']) : ['chat']);
    setMissionMode(false);
    setError('');
    setAssigneeOpen(false);
  }, [open, activity, categories]);

  useEffect(() => {
    if (!assigneeOpen) return;
    function close(event: MouseEvent) {
      if (assigneeRef.current && !assigneeRef.current.contains(event.target as Node)) setAssigneeOpen(false);
    }
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [assigneeOpen]);

  function toggleChannel(item: MissionChannel) {
    setChannels((current) => current.includes(item) ? current.filter((channel) => channel !== item) : [...current, item]);
  }

  function submit(event: FormEvent | null, kind: 'activity' | 'mission') {
    event?.preventDefault();
    if (!title.trim()) {
      setError('Informe o título da atividade.');
      return;
    }
    const mission = kind === 'mission' || (mode === 'edit' && (activity?.origin === 'leadership' || leadership));
    if (mission && channels.length === 0) {
      setError('Escolha quem vê a missão.');
      return;
    }
    const audience = mission ? channels : [];
    onSubmit({
      title,
      description,
      assignee,
      priority,
      category: mission ? audience.map((item) => CHANNEL_LABEL[item]).join(', ') : (category || 'Pessoal'),
      source: mission ? 'Missão da liderança' : 'Pessoal',
      origin: mission ? 'leadership' : 'mine',
      channel: audience[0] ?? null,
      channels: audience.length ? audience : null,
      dueDate: dueDate || null,
      status: activity?.status ?? status,
    });
  }

  function beginMission() {
    setMissionMode(true);
    setError('');
  }

  const field = 'h-11 w-full rounded-[14px] border-[1.5px] border-transparent bg-[#f6f5fa] px-3.5 text-sm shadow-none outline-none focus:border-[#9b82ff] focus:bg-white focus:shadow-[0_8px_22px_-12px_rgba(102,68,224,0.45)]';
  const legend = 'mb-1.5 text-[11.5px] font-bold tracking-[0.06em] text-[#8a85a0] uppercase';
  const editingMission = mode === 'edit' && (activity?.origin === 'leadership' || leadership);
  const showAudience = editingMission || missionMode;
  const initials = assignee.split(' ').map((part) => part[0]).slice(0, 2).join('');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent overlayClassName="bg-slate-900/25 backdrop-blur-md" className="rounded-[28px] border-0 p-6 shadow-[0_30px_70px_-20px_rgba(31,27,46,0.45),0_0_0_1px_#e8e4f4] sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="text-[21px] font-bold tracking-[-0.015em]">{mode === 'create' ? (missionMode ? 'Nova missão' : 'Nova atividade') : 'Editar atividade'}</DialogTitle>
          <DialogDescription className="text-[13px] text-[#8a85a0]">
            {mode === 'create' ? (missionMode ? 'Escolha quem vê a missão.' : 'A atividade entra na coluna escolhida.') : 'Atualize os dados desta atividade.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => submit(event, 'activity')} className="grid gap-3.5">
          <div>
            <Label htmlFor="atividade-titulo" className={legend}>Título</Label>
            <Input id="atividade-titulo" value={title} maxLength={100} onChange={(event) => setTitle(event.target.value)} placeholder="Nome da atividade" className={field} />
            {error ? <p className="mt-1 text-sm text-destructive">{error}</p> : null}
          </div>
          <div>
            <Label htmlFor="atividade-descricao" className={legend}>Descrição</Label>
            <Textarea id="atividade-descricao" value={description} maxLength={1000} onChange={(event) => setDescription(event.target.value)} placeholder="Descreva o que precisa ser feito" className="h-[76px] min-h-[76px] resize-none rounded-[14px] border-[1.5px] border-transparent bg-[#f6f5fa] px-3.5 py-3 text-sm leading-normal focus:border-[#9b82ff] focus:bg-white focus:shadow-[0_8px_22px_-12px_rgba(102,68,224,0.45)]" />
          </div>
          <div ref={assigneeRef} className="relative">
            <span className={legend}>Responsável</span>
            <button type="button" aria-haspopup="listbox" aria-expanded={assigneeOpen} onClick={() => setAssigneeOpen((value) => !value)} className={`${field} flex items-center gap-2.5 text-left`}>
              <span className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full bg-[#ece6ff] text-[10px] font-bold text-[#4f33b8]">{initials}</span>
              <span className="min-w-0 flex-1 truncate">{assignee}</span>
              <ChevronDown className={`h-4 w-4 text-[#8a85a0] transition-transform ${assigneeOpen ? 'rotate-180' : ''}`} />
            </button>
            {assigneeOpen ? (
              <div role="listbox" className="absolute right-0 left-0 z-20 mt-1 max-h-[184px] overflow-y-auto rounded-[22px] bg-white p-1.5 shadow-[14px_14px_30px_#d8d2ee,-8px_-8px_22px_#fff,0_0_0_1px_#e8e4f4]">
                {ACTIVITY_ASSIGNEES.map((person) => {
                  const mark = person.split(' ').map((part) => part[0]).slice(0, 2).join('');
                  const on = person === assignee;
                  return (
                    <button key={person} type="button" role="option" aria-selected={on} onClick={() => { setAssignee(person); setAssigneeOpen(false); }} className={`flex w-full items-center gap-2.5 rounded-[14px] px-2.5 py-2 text-left text-[13.5px] ${on ? 'font-semibold text-[#4f33b8] shadow-[3px_3px_8px_#d8d2ee,-3px_-3px_8px_#fff]' : 'hover:shadow-[3px_3px_8px_#d8d2ee,-3px_-3px_8px_#fff]'}`}>
                      <span className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full bg-[#ece6ff] text-[10px] font-bold text-[#4f33b8]">{mark}</span>
                      {person}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
          <div>
            <span className={legend}>Prioridade</span>
            <div className="flex items-center gap-1.5">
              {priorities.map((item) => {
                const dot = item === 'high' ? '#e5484d' : item === 'medium' ? '#f5a524' : '#2fb37c';
                const on = priority === item;
                return (
                  <button key={item} type="button" aria-pressed={on} onClick={() => setPriority(item)} className={`choice-chip flex items-center justify-center gap-1.5 rounded-[11px] text-[13px] outline-none ${on ? 'border-transparent bg-[#6644e0] text-white shadow-[0_6px_14px_-6px_rgba(102,68,224,0.7)]' : 'border border-[#e8e4f4] bg-white text-[#4a4560]'}`}>
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: on ? '#fff' : dot }} />
                    {PRIORITY_LABEL[item]}
                  </button>
                );
              })}
            </div>
          </div>
          {showAudience ? (
            <div>
              <span className={legend}>Quem vê a missão</span>
              <div className="flex min-h-[46px] items-center gap-1.5" role="group" aria-label="Quem vê a missão">
                {(Object.keys(CHANNEL_LABEL) as MissionChannel[]).map((item) => {
                  const on = channels.includes(item);
                  return (
                    <button key={item} type="button" aria-pressed={on} onClick={() => toggleChannel(item)} className={`choice-chip flex items-center justify-center gap-1.5 rounded-[11px] text-[13px] outline-none ${on ? 'border-transparent bg-[#6644e0] text-white shadow-[0_6px_14px_-6px_rgba(102,68,224,0.7)]' : 'border border-[#e8e4f4] bg-white text-[#4a4560]'}`}>
                      {CHANNEL_LABEL[item]}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
          <div>
            <Label htmlFor="atividade-prazo" className={legend}>Prazo</Label>
            <div className="relative">
              <Input id="atividade-prazo" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} className={`${field} pr-11 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0`} />
              <Calendar className="pointer-events-none absolute top-1/2 right-3.5 h-[18px] w-[18px] -translate-y-1/2 text-[#6644e0]" />
            </div>
          </div>
          <div className="mt-1 flex items-center justify-end gap-2.5 border-t border-[#e8e4f4] pt-4">
            <button type="button" onClick={() => onOpenChange(false)} className="h-11 rounded-full px-[18px] text-sm font-semibold text-[#4a4560] hover:bg-[#f6f3ff] hover:text-[#4f33b8]">Cancelar</button>
            {mode === 'create' ? (
              <button type="button" onClick={() => missionMode ? submit(null, 'mission') : beginMission()} className="h-11 rounded-full border border-[#d9ccff] bg-white px-5 text-sm font-semibold text-[#4f33b8] hover:bg-[#f6f3ff]">Criar missão</button>
            ) : null}
            <button type="submit" className="h-11 rounded-full bg-[#6644e0] px-6 text-[14.5px] font-bold text-white shadow-[0_10px_20px_-10px_rgba(102,68,224,0.8)] hover:bg-[#4f33b8]">{mode === 'create' ? 'Criar atividade' : 'Salvar'}</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};
