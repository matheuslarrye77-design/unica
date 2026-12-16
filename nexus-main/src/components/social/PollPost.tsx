import { ListChecks } from 'lucide-react';
import { useEffect, useRef, useState, type FC, type KeyboardEvent, type MouseEvent } from 'react';
import { ReadMore } from './ReadMore';
import type { SocialPost } from './types';

export function previewVote(post: SocialPost, optionId: string): SocialPost {
  if (post.pollClosed || !post.poll?.some((option) => option.id === optionId)) return post;
  const poll = post.poll.map((option) => ({ ...option }));
  const current = new Set(post.votedIds?.length ? post.votedIds : post.votedId ? [post.votedId] : []);
  const chosen = poll.find((option) => option.id === optionId);
  if (!chosen) return post;
  if (post.pollMultiple) {
    if (current.has(optionId)) {
      current.delete(optionId);
      chosen.votes = Math.max(0, chosen.votes - 1);
    } else {
      current.add(optionId);
      chosen.votes += 1;
    }
  } else if (current.has(optionId)) {
    current.delete(optionId);
    chosen.votes = Math.max(0, chosen.votes - 1);
  } else {
    for (const option of poll) {
      if (current.has(option.id)) option.votes = Math.max(0, option.votes - 1);
    }
    current.clear();
    current.add(optionId);
    chosen.votes += 1;
  }
  const votedIds = [...current];
  return { ...post, poll, votedIds, votedId: post.pollMultiple ? (votedIds[0] ?? null) : (votedIds[0] ?? null) };
}

export function sameVote(left: SocialPost, right: SocialPost) {
  const ids = (post: SocialPost) => [...(post.votedIds?.length ? post.votedIds : post.votedId ? [post.votedId] : [])].sort().join('|');
  return ids(left) === ids(right);
}

const FACE = ['#f6d7b8', '#f6c9d8', '#d9ccff', '#c9e4f6', '#d7f0d4', '#f8e3b0'];

function faceTone(name: string) {
  let hash = 0;
  for (const char of name) hash = (hash + char.charCodeAt(0)) % FACE.length;
  return FACE[hash];
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : (parts[0]?.slice(0, 2) ?? '');
  return letters.toUpperCase();
}

const VoterFaces: FC<{ people: { name: string; avatar?: string }[] }> = ({ people }) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: globalThis.MouseEvent) => {
      const target = event.target instanceof Element ? event.target : event.target instanceof Node ? event.target.parentElement : null;
      if (!target || !box.current?.contains(target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  if (!people.length) return null;
  const shown = people.slice(-3);
  const extra = people.length - shown.length;
  const stop = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <span ref={box} className="relative flex items-center">
      <button type="button" aria-label="Ver quem votou" aria-expanded={open} className="flex items-center -space-x-2" onMouseDown={stop} onClick={(event) => { stop(event); setOpen((value) => !value); }}>
        {shown.map((person, index) => (
          person.avatar ? (
            <img key={`${person.name}-${index}`} src={person.avatar} alt="" className="h-6 w-6 rounded-full border-2 border-white object-cover" />
          ) : (
            <span key={`${person.name}-${index}`} className="grid h-6 w-6 place-items-center rounded-full border-2 border-white text-[8px] font-bold text-[#4a4560]" style={{ background: faceTone(person.name) }}>{initials(person.name)}</span>
          )
        ))}
        {extra > 0 ? <span className="grid h-6 min-w-6 place-items-center rounded-full border-2 border-white bg-[#ece6ff] px-1 text-[10px] font-bold text-[#4f33b8]">+{extra}</span> : null}
      </button>
      {open ? (
        <span className="absolute top-8 right-0 z-30 max-h-52 w-56 overflow-y-auto rounded-2xl bg-white p-1.5 text-left shadow-[14px_14px_30px_#d8d2ee,-8px_-8px_22px_#fff,0_0_0_1px_#e8e4f4]" onMouseDown={stop} onClick={stop}>
          {people.map((person, index) => (
            <span key={`${person.name}-${index}`} className="flex items-center gap-2 rounded-xl px-2 py-1.5">
              {person.avatar ? <img src={person.avatar} alt="" className="h-8 w-8 rounded-full object-cover" /> : <span className="grid h-8 w-8 place-items-center rounded-full text-[11px] font-bold text-[#4a4560]" style={{ background: faceTone(person.name) }}>{initials(person.name)}</span>}
              <span className="min-w-0 truncate text-[13px] font-medium text-[#1f1b2e]">{person.name}</span>
            </span>
          ))}
        </span>
      ) : null}
    </span>
  );
};

export const PollPost: FC<{ post: SocialPost; onVote: (optionId: string) => void | Promise<unknown>; expandId?: string; optionsOnly?: boolean }> = ({ post, onVote, expandId, optionsOnly = false }) => {
  const busy = useRef(false);
  function choose(optionId: string) {
    if (busy.current || post.pollClosed) return;
    busy.current = true;
    void Promise.resolve(onVote(optionId)).finally(() => { busy.current = false; });
  }
  function onKey(event: KeyboardEvent<HTMLDivElement>, optionId: string) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    choose(optionId);
  }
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
              <div role="button" tabIndex={post.pollClosed ? -1 : 0} aria-pressed={selected} aria-disabled={post.pollClosed} onClick={() => choose(option.id)} onKeyDown={(event) => onKey(event, option.id)} className={`relative mb-2 flex w-full cursor-pointer items-center gap-2.5 overflow-visible rounded-xl bg-[#f6f5fa] py-[11px] pl-3.5 text-left text-[13px] font-medium ${post.pollClosed ? 'cursor-default' : ''} ${selected ? 'font-semibold text-[#4f33b8] shadow-[0_0_0_1.5px_#7c5cf5]' : 'hover:shadow-[0_0_0_1.5px_#d9ccff]'}`}>
                <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
                  <i className="absolute inset-y-0 left-0 bg-[#ece6ff] transition-[width] duration-300" style={{ width: `${revealed ? percent : 0}%` }} />
                </span>
                <span className="relative min-w-0 flex-1 truncate text-left">{option.label}</span>
                <span className="relative flex shrink-0 items-center gap-2 pr-3.5">
                  {post.pollShowVoters ? <VoterFaces people={(post.pollVoters ?? []).filter((voter) => voter.optionId === option.id)} /> : null}
                  {revealed ? <em className="shrink-0 text-[12px] font-semibold text-[#8a85a0] not-italic">{option.votes}</em> : null}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      <small className="mt-0.5 block text-[11.5px] text-[#8a85a0]">{note}</small>
    </div>
  );
};
