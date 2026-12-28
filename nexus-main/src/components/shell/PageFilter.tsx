import { ChevronDown, Filter } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { FC, ReactNode } from 'react';

export const PageFilterButton: FC<{ open: boolean; label: string; onClick: () => void }> = ({ open, label, onClick }) => (
  <button type="button" aria-expanded={open} aria-haspopup="true" onClick={onClick} className={cn('inline-flex h-[42px] items-center gap-2.5 rounded-full bg-white pr-2 pl-4 text-sm font-semibold text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff,0_0_0_1px_#e8e4f4] hover:bg-[#f6f3ff] hover:text-[#4f33b8]', open && 'text-[#4f33b8]')}>
    <Filter className="h-4 w-4" />
    Filtros
    <span className="inline-flex items-center rounded-full bg-[#f6f3ff] px-3 py-1 text-[12.5px] font-semibold text-[#4f33b8]">{label}</span>
    <ChevronDown className={cn('h-4 w-4 text-[#8a85a0] transition-transform', open && 'rotate-180')} />
  </button>
);

export const PageFilterMenu: FC<{ children: ReactNode; wide?: boolean; mobileStart?: boolean }> = ({ children, wide, mobileStart }) => (
  <div className={cn('absolute right-0 z-20 mt-2.5 flex max-w-[calc(100vw-2rem)] flex-col gap-2 rounded-[22px] bg-white p-2.5 shadow-[0_12px_28px_rgba(74,69,96,0.14),0_0_0_1px_#e8e4f4]', mobileStart && 'max-sm:right-auto max-sm:left-0', wide ? 'w-[284px]' : 'w-[256px]')}>
    {children}
  </div>
);

export const PageFilterOption: FC<{ label: string; count: number; selected?: boolean; dot?: string; icon?: ReactNode; onClick: () => void }> = ({ label, count, selected, dot, icon, onClick }) => (
  <button type="button" onClick={onClick} className={cn('flex h-10 items-center gap-2.5 rounded-full bg-white pr-2 pl-4 text-[13.5px] font-semibold text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff] hover:bg-[#f6f3ff] hover:text-[#4f33b8]', selected && 'bg-[#f6f3ff] text-[#4f33b8]')}>
    {icon ?? <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: dot ?? '#7c5cf5' }} />}
    {label}
    <em className="ml-auto grid h-6 min-w-6 place-items-center rounded-xl bg-[#f6f5fa] px-1.5 text-[11.5px] not-italic text-[#8a85a0]">{count}</em>
  </button>
);
