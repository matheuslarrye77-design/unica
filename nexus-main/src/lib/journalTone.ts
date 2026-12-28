import type { JournalCategory } from '@/data/journal';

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

export const journalBorder: Record<JournalCategory, string> = {
  social: 'border-l-[#6B33F6]',
  processos: 'border-l-[#4600F3]',
  urgente: 'border-l-[#DB2777]',
  treinamentos: 'border-l-[#16A34A]',
};
