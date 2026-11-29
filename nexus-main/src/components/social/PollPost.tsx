import { ListChecks } from 'lucide-react';
import { type FC } from 'react';
import { ReadMore } from './ReadMore';
import type { SocialPost } from './types';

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
              {post.pollShowVoters && (post.pollVoters ?? []).some((voter) => voter.optionId === option.id) ? (
                <p className="-mt-1 mb-2 px-1 text-[11.5px] text-[#8a85a0]">{(post.pollVoters ?? []).filter((voter) => voter.optionId === option.id).map((voter) => voter.name).join(', ')}</p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <small className="mt-0.5 block text-[11.5px] text-[#8a85a0]">{note}</small>
    </div>
  );
};
