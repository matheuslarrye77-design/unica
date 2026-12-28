import { shownAvatar, useLivePhoto } from '@/lib/session';
import { useTeamDirectory } from '@/lib/useTeamDirectory';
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

function prazoLabel(iso: string, closed: boolean) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const stamp = date.toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  return closed ? `Encerrada em ${stamp}` : `Encerra ${stamp}`;
}

const VoterFaces: FC<{ people: { name: string; avatar?: string; userId?: string }[] }> = ({ people }) => {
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
  const shown = people.slice(0, 3).map((person) => ({ ...person, avatar: shownAvatar(person.userId, person.name, person.avatar ?? '') }));
  const extra = people.length - shown.length;
  const stop = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <span ref={box} className="relative flex items-center">
      <button type="button" aria-label="Ver quem votou" aria-expanded={open} className="flex items-center" onMouseDown={stop} onClick={(event) => { stop(event); setOpen((value) => !value); }}>
        {shown.map((person, index) => (
          person.avatar ? (
            <img key={`${person.name}-${index}`} src={person.avatar} alt="" className={`h-[38px] w-[38px] rounded-full border-2 border-white object-cover ${index ? '-ml-2.5' : ''}`} />
          ) : (
            <span key={`${person.name}-${index}`} className={`grid h-[38px] w-[38px] place-items-center rounded-full border-2 border-white text-[13px] font-bold text-[#4a4560] ${index ? '-ml-2.5' : ''}`} style={{ background: faceTone(person.name) }}>{initials(person.name)}</span>
          )
        ))}
        {extra > 0 ? <span className="-ml-2.5 grid h-[38px] min-w-[38px] place-items-center rounded-full border-2 border-white bg-[#ece6ff] px-1 text-[12px] font-bold text-[#4f33b8]">+{extra}</span> : null}
      </button>
      {open ? (
        <span className="absolute top-11 right-0 z-30 max-h-52 w-56 overflow-y-auto rounded-2xl bg-white p-1.5 text-left shadow-[14px_14px_30px_#d8d2ee,-8px_-8px_22px_#fff,0_0_0_1px_#e8e4f4]" onMouseDown={stop} onClick={stop}>
          {people.map((person, index) => {
            const avatar = shownAvatar(person.userId, person.name, person.avatar ?? '');
            return (
              <span key={`${person.name}-${index}`} className="flex items-center gap-2 rounded-xl px-2 py-1.5">
                {avatar ? <img src={avatar} alt="" className="h-8 w-8 rounded-full object-cover" /> : <span className="grid h-8 w-8 place-items-center rounded-full text-[11px] font-bold text-[#4a4560]" style={{ background: faceTone(person.name) }}>{initials(person.name)}</span>}
                <span className="min-w-0 truncate text-[13px] font-medium text-[#1f1b2e]">{person.name}</span>
              </span>
            );
          })}
        </span>
      ) : null}
    </span>
  );
};

export const PollPost: FC<{ post: SocialPost; onVote: (optionId: string) => void | Promise<unknown>; expandId?: string; optionsOnly?: boolean }> = ({ post, onVote, expandId, optionsOnly = false }) => {
  useLivePhoto();
  useTeamDirectory();
  const busy = useRef(false);
  const [votesOpen, setVotesOpen] = useState(false);
  function choose(optionId: string) {
    if (busy.current || post.pollClosed) return;
    busy.current = true;
    void Promise.resolve(onVote(optionId)).finally(() => { busy.current = false; });
  }
  function onKey(event: KeyboardEvent<HTMLButtonElement>, optionId: string) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    choose(optionId);
  }
  const options = post.poll ?? [];
  const total = options.reduce((sum, option) => sum + option.votes, 0);
  const picked = new Set(post.votedIds?.length ? post.votedIds : post.votedId ? [post.votedId] : []);
  const max = Math.max(1, ...options.map((option) => option.votes));
  const voters = post.pollVoters ?? [];
  const people = post.pollShowVoters && voters.length ? new Set(voters.map((voter) => voter.name)).size : total;
  const closes = post.pollClosesAt ? prazoLabel(post.pollClosesAt, Boolean(post.pollClosed)) : '';
  const hint = post.pollClosed ? 'Votação encerrada' : post.pollMultiple ? 'Selecione uma ou mais opções' : 'Selecione uma opção';
  return (
    <div className="mt-3 w-full rounded-[14px] border border-[#ebe7f8] bg-white px-[22px] pt-[22px] pb-2 shadow-[0_8px_26px_rgba(60,40,140,.14)]">
      {optionsOnly ? (
        <p className="mb-4 text-[15px] text-[#5f5a75]">{hint}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="min-w-0 text-[21px] font-bold text-[#211d35]">
              <ReadMore id={expandId ?? `${post.id}-enquete`} text={post.body} className="font-bold" />
            </h2>
            {closes ? (
              <span className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-[9px] text-[13px] font-semibold text-[#3b3552] shadow-[0_4px_14px_rgba(80,50,180,.18)]">
                <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#7c5cf0" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                {closes}
              </span>
            ) : null}
          </div>
          <p className="mt-1.5 mb-4 text-[15px] text-[#5f5a75]">{hint}</p>
        </>
      )}
      {optionsOnly && closes ? (
        <span className="mb-4 inline-flex items-center gap-2 rounded-full bg-white px-4 py-[9px] text-[13px] font-semibold text-[#3b3552] shadow-[0_4px_14px_rgba(80,50,180,.18)]">
          <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#7c5cf0" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          {closes}
        </span>
      ) : null}
      <div>
        {options.map((option) => {
          const selected = picked.has(option.id);
          const width = Math.round((option.votes / max) * 100);
          const peopleOnOption = voters.filter((voter) => voter.optionId === option.id);
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={selected}
              disabled={post.pollClosed}
              onClick={() => choose(option.id)}
              onKeyDown={(event) => onKey(event, option.id)}
              className={`block w-full border-0 bg-transparent px-0 py-2.5 text-left text-[#211d35] ${post.pollClosed ? 'cursor-default' : 'cursor-pointer'}`}
            >
              <span className="flex min-h-10 items-center gap-3">
                <span className={`grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full border-2 text-[15px] font-bold text-white ${selected ? 'border-[#4a00f0] bg-[#4a00f0]' : 'border-[#9a93b5] bg-transparent'}`}>{selected ? '✓' : ''}</span>
                <span className="min-w-0 flex-1 text-[17px] font-semibold break-words">{option.label}</span>
                {post.pollShowVoters ? <VoterFaces people={peopleOnOption} /> : null}
                <span className="min-w-4 text-right text-[17px] font-bold">{option.votes}</span>
              </span>
              <span className="mt-1.5 ml-[38px] block h-2.5 overflow-hidden rounded-[9px] bg-[#eeebf8]">
                <i className="block h-full rounded-[9px] bg-[#7c4dff] transition-[width] duration-300" style={{ width: `${width}%` }} />
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 mb-2.5 text-[15px] font-semibold text-[#4b4761]">{people} {people === 1 ? 'pessoa votou.' : 'pessoas votaram.'}</p>
      {post.pollShowVoters ? (
        <>
          <button type="button" className="min-h-12 w-full border-0 border-t border-[#e9e5f6] bg-transparent text-[16px] font-bold text-[#4a00f0]" onClick={() => setVotesOpen((open) => !open)}>
            {votesOpen ? 'Ocultar votos' : 'Ver votos'}
          </button>
          {votesOpen ? (
            <div className="pb-3 text-[15px] leading-[1.8] text-[#211d35]">
              {options.map((option) => {
                const names = voters.filter((voter) => voter.optionId === option.id).map((voter) => voter.name);
                return <div key={option.id}>{option.label}: {names.length ? names.join(', ') : 'nenhum voto'}</div>;
              })}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
};
