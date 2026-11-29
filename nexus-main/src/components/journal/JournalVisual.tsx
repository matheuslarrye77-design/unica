import { ZoomImage } from '@/components/social/PhotoGallery';
import { articleCover, categoryLabel, parseJournalPieces, resolveJournalAsset, type JournalArticle, type JournalCategory } from '@/data/journal';
import { cn } from '@/lib/utils';
import { FileText, GraduationCap, TriangleAlert, Users, type LucideIcon } from 'lucide-react';
import type { FC } from 'react';

export const categoryTone: Record<JournalCategory, { badge: string; badgeText: string; header: string; icon: string }> = {
  social: {
    badge: 'bg-[#EDE7FE] text-[#3600C2]',
    badgeText: 'text-[#3600C2]',
    header: 'bg-[linear-gradient(105deg,#F7EDFC_0%,#E9D2F7_100%)]',
    icon: 'text-[#4600F3]',
  },
  processos: {
    badge: 'bg-[#E4EEF9] text-[#1E4E8C]',
    badgeText: 'text-[#1E4E8C]',
    header: 'bg-[linear-gradient(105deg,#EEF4FD_0%,#D5E5F8_100%)]',
    icon: 'text-[#3A6AAD]',
  },
  urgente: {
    badge: 'bg-[#FDE7EE] text-[#9D174D]',
    badgeText: 'text-[#BE123C]',
    header: 'bg-[linear-gradient(105deg,#FDECEF_0%,#F6D0D9_100%)]',
    icon: 'text-[#E11D48]',
  },
  treinamentos: {
    badge: 'bg-[#E5F6EC] text-[#166534]',
    badgeText: 'text-[#166534]',
    header: 'bg-[linear-gradient(105deg,#F1FAF4_0%,#D4F0E0_100%)]',
    icon: 'text-[#15803D]',
  },
};

const categoryIcon: Record<JournalCategory, LucideIcon> = {
  social: Users,
  processos: FileText,
  urgente: TriangleAlert,
  treinamentos: GraduationCap,
};

export const journalListTone: Record<JournalCategory, { ac: string; b1: string; b2: string; bc: string; dot: string }> = {
  social: { ac: '#7c5cf5', b1: '#e6dcff', b2: '#c9a9f2', bc: '#4f33b8', dot: '#7c5cf5' },
  processos: { ac: '#3b82f6', b1: '#d3e5ff', b2: '#b3d1fa', bc: '#2559b8', dot: '#3b82f6' },
  urgente: { ac: '#e0518f', b1: '#ffd3da', b2: '#f9a6b6', bc: '#c2275a', dot: '#e0518f' },
  treinamentos: { ac: '#15803d', b1: '#d8f3e4', b2: '#a8e6c4', bc: '#166534', dot: '#15803d' },
};

export const JournalCategoryArt: FC<{ category: JournalCategory }> = ({ category }) => {
  if (category === 'social') {
    return (
      <svg width="52" height="46" viewBox="0 0 52 46" aria-hidden className="relative z-[1] shrink-0">
        <circle cx="19" cy="14" r="8" fill="#7c3fd8" />
        <path d="M3 42c0-9 7-15 16-15s16 6 16 15z" fill="#7c3fd8" />
        <circle cx="38" cy="19" r="6.5" fill="#9b5de8" />
        <path d="M28 43c0-7 5-12 11-12s11 5 11 12z" fill="#9b5de8" />
      </svg>
    );
  }
  if (category === 'processos') {
    return (
      <svg width="44" height="50" viewBox="0 0 44 50" aria-hidden className="relative z-[1] shrink-0">
        <path d="M7 3h20l12 12v30a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" fill="#fff" stroke="#2563eb" strokeWidth="4" strokeLinejoin="round" />
        <path d="M27 3v12h12" fill="none" stroke="#2563eb" strokeWidth="4" strokeLinejoin="round" />
        <path d="M13 26h18M13 34h12" stroke="#2563eb" strokeWidth="4" strokeLinecap="round" />
      </svg>
    );
  }
  if (category === 'urgente') {
    return (
      <svg width="56" height="50" viewBox="0 0 56 50" aria-hidden className="relative z-[1] shrink-0">
        <path d="M28 3 54 46a2 2 0 0 1-1.7 3H3.7A2 2 0 0 1 2 46z" fill="#e5192e" stroke="#e5192e" strokeWidth="3" strokeLinejoin="round" />
        <path d="M28 18v13" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
        <circle cx="28" cy="39" r="3" fill="#fff" />
      </svg>
    );
  }
  return (
    <svg width="50" height="46" viewBox="0 0 50 46" aria-hidden className="relative z-[1] shrink-0">
      <path d="M8 18 25 6l17 12v20a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2z" fill="#fff" stroke="#15803d" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M20 40V26h10v14" fill="none" stroke="#15803d" strokeWidth="3.5" />
    </svg>
  );
};

export const JournalBadge: FC<{ category: JournalCategory; onHeader?: boolean; className?: string }> = ({ category, onHeader, className }) => (
  <span className={cn(
    'inline-flex items-center rounded-full font-semibold leading-none',
    onHeader
      ? cn('bg-white px-4 py-2 text-base', categoryTone[category].badgeText)
      : cn('px-3 py-1.5 text-sm', categoryTone[category].badge),
    className,
  )}>
    {categoryLabel(category)}
  </span>
);

const cardArt: Partial<Record<JournalCategory, { src: string; label: string }>> = {
  social: { src: '/jornal/cards/social.png?v=2', label: 'left-[4%] top-[27%] h-[46%] w-[40%]' },
  processos: { src: '/jornal/cards/processos.png?v=2', label: 'left-[4%] top-[26%] h-[46%] w-[38%]' },
  urgente: { src: '/jornal/cards/urgente.png?v=2', label: 'left-[7%] top-[26%] h-[48%] w-[37%]' },
  treinamentos: { src: '/jornal/cards/treinamentos.png?v=3', label: 'left-[4%] top-[24%] h-[52%] w-[56%]' },
};

export const JournalRichText: FC<{ content: string; className?: string }> = ({ content, className }) => {
  const pieces = parseJournalPieces(content);
  return (
    <div className={className}>
      {pieces.map((piece) => {
        if (piece.kind === 'image') {
          return <ZoomImage key={piece.id} src={resolveJournalAsset(piece.ref)} className="my-3 w-full rounded-2xl object-cover" />;
        }
        if (!piece.text) return null;
        return <p key={piece.id} className="whitespace-pre-wrap">{piece.text}</p>;
      })}
    </div>
  );
};

export const JournalCover: FC<{ article: Pick<JournalArticle, 'title' | 'content' | 'category' | 'cover' | 'media'>; compact?: boolean }> = ({ article, compact }) => {
  const photo = articleCover(article);
  const tone = categoryTone[article.category];
  const art = cardArt[article.category];
  if (photo && art) {
    return (
      <div className="relative overflow-hidden rounded-[18px]">
        <img src={photo} alt="" className="block aspect-[1400/320] h-auto w-full object-cover" />
        <span className={cn('absolute flex items-center justify-center rounded-full bg-white text-center font-semibold leading-none', art.label, tone.badgeText, compact ? 'text-lg' : 'text-xl')}>
          {categoryLabel(article.category)}
        </span>
      </div>
    );
  }
  if (art) {
    return (
      <div className="relative">
        <img src={art.src} alt="" className="block h-auto w-full" />
        <span className={cn('absolute flex items-center justify-center text-center font-semibold leading-none', art.label, tone.badgeText, compact ? 'text-lg' : 'text-xl')}>
          {categoryLabel(article.category)}
        </span>
      </div>
    );
  }
  const image = articleCover(article);
  const Icon = categoryIcon[article.category];
  const height = compact ? 'h-[58px]' : 'h-[74px]';
  if (image) {
    return (
      <div className={cn('relative overflow-hidden rounded-[18px]', height)}>
        <img src={image} alt="" className="h-full w-full object-cover" />
        <JournalBadge category={article.category} onHeader className="absolute top-3 left-3" />
      </div>
    );
  }
  return (
    <div className={cn('flex aspect-[4.76/1] items-center justify-between rounded-[18px] px-4', tone.header)}>
      <JournalBadge category={article.category} onHeader />
      <Icon className={cn(compact ? 'h-5 w-5' : 'h-7 w-7', tone.icon)} strokeWidth={1.75} />
    </div>
  );
};
