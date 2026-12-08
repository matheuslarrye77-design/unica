import { useRef, useState, type FC } from 'react';

export function nextRate(rate: number) {
  if (rate === 1) return 1.5;
  if (rate === 1.5) return 2;
  return 1;
}

export function rateLabel(rate: number) {
  return rate === 1 ? '1x' : `${rate}x`;
}

export const SpeedButton: FC<{ rate: number; onCycle: () => void }> = ({ rate, onCycle }) => (
  <button
    type="button"
    aria-label="Velocidade"
    onClick={(event) => {
      event.preventDefault();
      event.stopPropagation();
      onCycle();
    }}
    className="h-6 min-w-[38px] shrink-0 rounded-full bg-white px-2 text-[11.5px] font-extrabold text-[#5530c4] shadow-[0_0_0_1px_#e8e4f4]"
  >
    {rateLabel(rate)}
  </button>
);

export function useAudioRate() {
  const ref = useRef<HTMLAudioElement>(null);
  const rateRef = useRef(1);
  const [rate, setRate] = useState(1);
  const cycle = () => {
    const next = nextRate(rateRef.current);
    rateRef.current = next;
    setRate(next);
    if (ref.current) ref.current.playbackRate = next;
  };
  const apply = () => {
    if (ref.current) ref.current.playbackRate = rateRef.current;
  };
  return { ref, rate, cycle, apply };
}

export const RatedAudio: FC<{ src: string; className?: string; preload?: 'none' | 'metadata' | 'auto' }> = ({ src, className = 'h-10 min-w-0 flex-1', preload = 'metadata' }) => {
  const { ref, rate, cycle, apply } = useAudioRate();
  return (
    <div className="flex w-full items-center gap-2">
      <audio ref={ref} src={src} controls preload={preload} className={className} onPlay={apply} />
      <SpeedButton rate={rate} onCycle={cycle} />
    </div>
  );
};
