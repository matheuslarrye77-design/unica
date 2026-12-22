import { cn } from '@/lib/utils';
import { UserRound } from 'lucide-react';
import { useState, type FC } from 'react';

export const PersonFace: FC<{ src?: string; className?: string; iconClassName?: string }> = ({ src, className, iconClassName }) => {
  const [failed, setFailed] = useState(false);
  const photo = src?.trim() ?? '';
  if (!photo || failed) {
    return (
      <span className={cn('grid place-items-center bg-[#ece6ff] text-[#8a85a0]', className)} aria-hidden="true">
        <UserRound className={iconClassName ?? 'h-5 w-5'} />
      </span>
    );
  }
  return <img src={photo} alt="" className={className} onError={() => setFailed(true)} />;
};
