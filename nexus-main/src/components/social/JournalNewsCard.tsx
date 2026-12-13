import { WaveAudio } from '@/components/social/WaveAudio';
import { resolveJournalAsset, type JournalCategory, type JournalMedia } from '@/data/journal';
import { Link } from 'react-router-dom';
import type { FC } from 'react';

export const journalBorder: Record<JournalCategory, string> = {
  social: 'border-l-[#6B33F6]',
  processos: 'border-l-[#4600F3]',
  urgente: 'border-l-[#DB2777]',
  treinamentos: 'border-l-[#16A34A]',
};

export const JournalNewsCard: FC<{ title: string; category?: JournalCategory | string; excerpt: string; href?: string; media?: JournalMedia[] }> = ({ title, excerpt, href, media = [] }) => {
  const videos = media.filter((item) => item.kind === 'video' && item.url);
  const audios = media.filter((item) => item.kind === 'audio' && item.url);
  return (
    <div className="relative overflow-hidden rounded-2xl border border-gray-100 bg-white p-5 shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
      <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#6B33F6]">Notícia do jornal</span>
      <h3 className="relative mt-2 text-[22px] font-semibold leading-7 tracking-[-0.03em] text-gray-800">{title}</h3>
      {excerpt ? <p className="relative mt-2 line-clamp-3 text-[14px] leading-6 text-gray-500">{excerpt}</p> : null}
      {videos.map((item) => <video key={item.id} src={resolveJournalAsset(item.url)} controls playsInline preload="metadata" className="mt-3 block h-auto min-h-[180px] max-h-[420px] w-full rounded-xl bg-black object-contain" />)}
      {audios.map((item) => <div key={item.id} className="mt-3 w-full"><WaveAudio url={resolveJournalAsset(item.url)} start={item.start} duration={item.duration} /></div>)}
      {href ? <Link to={href} className="relative mt-4 inline-flex text-[14px] font-semibold text-blue-600">Ler notícia</Link> : null}
    </div>
  );
};
