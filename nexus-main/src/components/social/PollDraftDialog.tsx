import { localDateTimeMin, pollCloseBlocked, pollCloseIsPast } from '@/lib/pollClose';
import { ListChecks } from 'lucide-react';
import { type FC, type FormEvent } from 'react';
import { createPortal } from 'react-dom';

export type PollDraft = {
  question: string;
  options: string[];
  multiple: boolean;
  showVoters: boolean;
  closes: string;
};

export const PollDraftDialog: FC<{
  draft: PollDraft | null;
  tried: boolean;
  originalCloses?: string;
  onChange: (draft: PollDraft) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent) => void;
}> = ({ draft, tried, originalCloses = '', onChange, onClose, onSubmit }) => {
  if (!draft) return null;
  const closesBlocked = pollCloseBlocked(draft.closes, originalCloses);
  const keepPastClose = Boolean(originalCloses) && pollCloseIsPast(originalCloses);
  return createPortal(
    <div data-journal-overlay className="composer-shade pointer-events-auto fixed inset-0 z-[80] grid place-items-center bg-[rgba(31,27,46,.4)] p-4" style={{ pointerEvents: 'auto', zIndex: 120 }} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form onSubmit={onSubmit} className="composer-sheet pointer-events-auto max-h-[calc(100vh-32px)] w-[min(440px,100%)] overflow-y-auto rounded-[22px] bg-white px-[26px] pt-6 pb-[22px] shadow-[0_30px_80px_-20px_rgba(79,51,184,.45)] [scrollbar-width:none]" style={{ pointerEvents: 'auto' }} autoComplete="off" onMouseDown={(event) => event.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between">
          <h2 className="flex items-center gap-2.5 text-[18px] font-bold text-[#1f1b2e]"><ListChecks className="h-5 w-5 text-[#6644e0]" />Nova enquete</h2>
          <button type="button" aria-label="Fechar" onClick={onClose} className="grid h-[30px] w-[30px] place-items-center rounded-full text-[18px] text-[#8a85a0] hover:bg-[#f6f3ff] hover:text-[#6644e0]">×</button>
        </div>
        <label className="mb-2 block text-[11px] font-semibold tracking-[0.08em] text-[#8a85a0] uppercase" htmlFor="enquete-pergunta">Pergunta</label>
        <input id="enquete-pergunta" value={draft.question} maxLength={120} placeholder="O que você quer perguntar?" onChange={(event) => onChange({ ...draft, question: event.target.value })} className={`h-11 w-full rounded-[14px] border-[1.5px] bg-[#f6f5fa] px-3.5 text-sm outline-none focus:border-[#9b82ff] focus:bg-white ${tried && !draft.question.trim() ? 'border-[#e5484d]' : 'border-transparent'}`} />
        <div className="mt-[18px] mb-2.5 flex flex-col gap-2">
          {draft.options.map((option, index) => (
            <div key={index} className="flex items-center gap-2">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#ece6ff] text-[11px] font-bold text-[#4f33b8]">{index + 1}</span>
              <input value={option} maxLength={60} placeholder={`Opção ${index + 1}`} onChange={(event) => onChange({ ...draft, options: draft.options.map((item, itemIndex) => itemIndex === index ? event.target.value : item) })} className={`h-11 min-w-0 flex-1 rounded-[14px] border-[1.5px] bg-[#f6f5fa] px-3.5 text-sm outline-none focus:border-[#9b82ff] focus:bg-white ${tried && !option.trim() ? 'border-[#e5484d]' : 'border-transparent'}`} />
              {draft.options.length > 2 ? <button type="button" aria-label={`Remover opção ${index + 1}`} onClick={() => onChange({ ...draft, options: draft.options.filter((_, itemIndex) => itemIndex !== index) })} className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full text-[17px] text-[#8a85a0] hover:bg-[#fff1f1] hover:text-[#e5484d]">×</button> : null}
            </div>
          ))}
        </div>
        {draft.options.length < 6 ? <button type="button" onClick={() => onChange({ ...draft, options: [...draft.options, ''] })} className="mb-3 px-1 py-1.5 text-[13px] font-semibold text-[#6644e0]">+ Adicionar opção</button> : null}
        <label className="mt-1 flex w-fit cursor-pointer items-center gap-[9px] text-[13px] text-[#4a4560] select-none">
          <input type="checkbox" checked={draft.multiple} onChange={(event) => onChange({ ...draft, multiple: event.target.checked })} className="peer sr-only" />
          <span className="relative h-5 w-[34px] shrink-0 rounded-full bg-[#d9d5e8] transition peer-checked:bg-[#7c5cf5] after:absolute after:top-0.5 after:left-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow-[0_1px_3px_rgba(0,0,0,.2)] after:transition peer-checked:after:translate-x-[14px]" />
          Permitir várias respostas
        </label>
        <label className="mt-3 flex w-fit cursor-pointer items-center gap-[9px] text-[13px] text-[#4a4560] select-none">
          <input type="checkbox" checked={draft.showVoters} onChange={(event) => onChange({ ...draft, showVoters: event.target.checked })} className="peer sr-only" />
          <span className="relative h-5 w-[34px] shrink-0 rounded-full bg-[#d9d5e8] transition peer-checked:bg-[#7c5cf5] after:absolute after:top-0.5 after:left-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow-[0_1px_3px_rgba(0,0,0,.2)] after:transition peer-checked:after:translate-x-[14px]" />
          Mostrar usuários
        </label>
        <label className="mt-4 mb-2 block text-[11px] font-semibold tracking-[0.08em] text-[#8a85a0] uppercase" htmlFor="enquete-encerra">Encerra</label>
        <input id="enquete-encerra" type="datetime-local" min={keepPastClose ? undefined : localDateTimeMin()} value={draft.closes} onChange={(event) => onChange({ ...draft, closes: event.target.value })} className={`h-11 w-full rounded-[14px] border-[1.5px] bg-[#f6f5fa] px-3.5 text-sm outline-none focus:border-[#9b82ff] focus:bg-white ${tried && closesBlocked ? 'border-[#e5484d]' : 'border-transparent'}`} />
        {tried && closesBlocked ? <p className="mt-2 text-[13px] font-medium text-[#e5484d]">A data de encerramento precisa ser no futuro.</p> : null}
        <div className="mt-5 flex justify-end gap-2 border-t border-[#e8e4f4] pt-4">
          <button type="button" onClick={onClose} className="rounded-[11px] px-5 py-[11px] text-sm font-semibold text-[#6b6682] hover:bg-[#f6f3ff]">Cancelar</button>
          <button type="submit" className="rounded-[11px] bg-[#6644e0] px-5 py-[11px] text-sm font-semibold text-white shadow-[0_8px_18px_-8px_rgba(102,68,224,.8)] hover:bg-[#4f33b8]">Adicionar enquete</button>
        </div>
      </form>
    </div>,
    document.body,
  );
};
