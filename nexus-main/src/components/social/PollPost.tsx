import { ListChecks } from 'lucide-react';
import { useEffect, useRef, useState, type FC } from 'react';
import { ReadMore } from './ReadMore';
import type { SocialPost } from './types';

const VoterFaces: FC<{ people: { name: string; avatar?: string }[] }> = ({ people }) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : event.target instanceof Node ? event.target.parentElement : null;
      if (!target || !box.current?.contains(target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  if (!people.length) return null;
  const last = people.slice(-2);
  return (
    <div ref={box} className="relative -mt-1 mb-2 flex items-center gap-1.5 px-1">
      <span className="flex -space-x-2">
        {last.map((person, index) => (
          person.avatar ? (
            <img key={`${person.name}-${index}`} src={person.avatar} alt="" className="h-6 w-6 rounded-full border-2 border-white object-cover" />
          ) : (
            <span key={`${person.name}-${index}`} className="grid h-6 w-6 place-items-center rounded-full border-2 border-white bg-[#ece6ff] text-[10px] font-bold text-[#4f33b8]">{person.name.slice(0, 1).toUpperCase()}</span>
          )
        ))}
      </span>
      <button type="button" aria-label="Ver quem votou" aria-expanded={open} className="grid h-6 min-w-6 place-items-center rounded-full bg-[#ece6ff] px-1.5 text-[13px] font-bold leading-none text-[#4f33b8]" onClick={() => setOpen((value) => !value)}>+</button>
      {open ? (
        <div className="absolute top-8 left-0 z-20 max-h-52 w-56 overflow-y-auto rounded-2xl bg-white p-1.5 shadow-[14px_14px_30px_#d8d2ee,-8px_-8px_22px_#fff,0_0_0_1px_#e8e4f4]">
          {people.map((person, index) => (
            <div key={`${person.name}-${index}`} className="flex items-center gap-2 rounded-xl px-2 py-1.5">
              {person.avatar ? <img src={person.avatar} alt="" className="h-8 w-8 rounded-full object-cover" /> : <span className="grid h-8 w-8 place-items-center rounded-full bg-[#ece6ff] text-[12px] font-bold text-[#4f33b8]">{person.name.slice(0, 1).toUpperCase()}</span>}
              <span className="min-w-0 truncate text-[13px] font-medium text-[#1f1b2e]">{person.name}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
};

export const PollPost: FC<{ post: SocialPost; onVote: (optionId: string) => void; expandId?: string; optionsOnly?: boolean }> = ({ post, onVote, expandId, optionsOnly = false }) => {
  const total = (post.poll ?? []).reduce((sum, option) => sum + option.votes, 0);
  const picked = new Set(post.votedIds?.length ? post.votedIds : post.votedId ? [post.votedId] : []);
  const revealed = picked.size > 0 || post.pollClosed;
  const closes = post.pollClosesAt ? new Date(post.pollClosesAt) : null;
  const note = [
    `${total} ${total === 1 ? 'voto' : 'votos'}`,
    post.pollMultiple ? 'várias respostas' : '',
    closes ? `Encerra ${closes.toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}` : '',
    post.pollClosed ? 'Encerrada' : '',
  ].filter(Boolean).join(' · ');
  return (
    <div className="mt-3 w-full rounded-[20px] bg-white px-4 pt-4 pb-2.5 shadow-[6px_6px_14px_#d8d2ee,-4px_-4px_12px_#fff,0_0_0_1px_#e8e4f4]">
      {optionsOnly ? null : (
        <div className="mb-3 flex items-start gap-2 text-[14.5px] font-bold text-[#1f1b2e]">
          <ListChecks className="mt-0.5 h-[17px] w-[17px] shrink-0 text-[#7c5cf5]" />
          <ReadMore id={expandId ?? `${post.id}-enquete`} text={post.body} className="font-bold" />
        </div>
      )}
      <ul>
        {(post.poll ?? []).map((option) => {
          const percent = total === 0 ? 0 : Math.round((option.votes / total) * 100);
          const selected = picked.has(option.id);
          return (
            <li key={option.id}>
              <button
                type="button"
                disabled={post.pollClosed}
                onClick={() => onVote(option.id)}
                className={`relative mb-2 flex w-full items-center justify-between gap-2.5 overflow-hidden rounded-xl bg-[#f6f5fa] px-3.5 py-[11px] text-left text-[13px] font-medium disabled:cursor-default ${selected ? 'font-semibold text-[#4f33b8] shadow-[0_0_0_1.5px_#7c5cf5]' : 'hover:shadow-[0_0_0_1.5px_#d9ccff]'}`}
              >
                <i className="absolute inset-y-0 left-0 bg-[#ece6ff] transition-[width] duration-300" style={{ width: `${revealed ? percent : 0}%` }} />
                <span className="relative">{option.label}</span>
                {revealed ? <em className="relative shrink-0 text-[12px] font-semibold text-[#8a85a0] not-italic">{percent}%</em> : null}
              </button>
              {post.pollShowVoters ? <VoterFaces people={(post.pollVoters ?? []).filter((voter) => voter.optionId === option.id)} /> : null}
            </li>
          );
        })}
      </ul>
      <small className="mt-0.5 block text-[11.5px] text-[#8a85a0]">{note}</small>
    </div>
  );
};
