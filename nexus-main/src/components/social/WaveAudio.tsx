import { useEffect, useRef, useState, type FC, type MouseEvent as ReactMouseEvent } from 'react';
import { photoSrc } from '@/lib/photoSrc';
import { nextRate, rateLabel } from '@/lib/audioRate';

const playing = new Set<HTMLAudioElement>();
let currentAudio: HTMLAudioElement | null = null;
let playGeneration = 0;

function claimAudio(audio: HTMLAudioElement) {
  playGeneration += 1;
  currentAudio = audio;
  playing.forEach((other) => {
    if (other !== audio) other.pause();
  });
  return playGeneration;
}

function releaseAudio(audio: HTMLAudioElement) {
  if (currentAudio === audio) currentAudio = null;
}

function clock(seconds: number) {
  const total = Math.max(0, Math.round(seconds || 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function finite(value: number) {
  return Number.isFinite(value) && value > 0 && value < 1e7 ? value : 0;
}

function waveHeights(seed: string, count: number) {
  let hash = 0;
  for (const char of seed) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return Array.from({ length: count }, () => {
    hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
    return 6 + (hash >>> 24) % 22;
  });
}

function barCount(width: number) {
  const pitch = 5;
  if (width < pitch) return 0;
  return Math.floor((width + 2) / pitch);
}

export const WaveAudio: FC<{ url: string; start?: number; duration?: number; onRemove?: () => void }> = ({ url, start = 0, duration, onRemove }) => {
  const media = photoSrc(url);
  const audioRef = useRef<HTMLAudioElement>(null);
  const waveRef = useRef<HTMLDivElement>(null);
  const rateRef = useRef(1);
  const [rate, setRate] = useState(1);
  const [active, setActive] = useState(false);
  const [at, setAt] = useState(start);
  const [known, setKnown] = useState(duration && duration > 0 ? duration : 0);
  const [bars, setBars] = useState<number[]>([]);

  const length = () => {
    if (duration && duration > 0) return duration;
    const audio = audioRef.current;
    const full = audio ? finite(audio.duration) : 0;
    return full ? Math.max(0.1, full - start) : known;
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const remember = () => {
      const full = finite(audio.duration);
      if (full) setKnown(duration && duration > 0 ? duration : Math.max(0.1, full - start));
    };
    const tick = () => {
      if (!Number.isFinite(audio.currentTime) || audio.currentTime > 1e6) return;
      if (duration && audio.currentTime >= start + duration) {
        audio.pause();
        audio.currentTime = start;
        setActive(false);
        setAt(start);
        return;
      }
      setAt(audio.currentTime);
    };
    const onPlay = () => {
      if (currentAudio && currentAudio !== audio) {
        audio.pause();
        setActive(false);
        return;
      }
      currentAudio = audio;
      playing.forEach((other) => {
        if (other !== audio) other.pause();
      });
      setActive(true);
    };
    const onPause = () => {
      releaseAudio(audio);
      setActive(false);
    };
    const onEnded = () => {
      audio.currentTime = start;
      setAt(start);
      setActive(false);
    };
    const onMeta = () => {
      if (finite(audio.duration)) { remember(); return; }
      if (duration && duration > 0) return;
      const unlock = () => {
        audio.removeEventListener('durationchange', unlock);
        if (audio.paused && (!Number.isFinite(audio.currentTime) || audio.currentTime > 1e6)) audio.currentTime = start;
        remember();
      };
      audio.addEventListener('durationchange', unlock);
      try { audio.currentTime = 1e101; } catch { /* o navegador revela a duração em seguida */ }
    };
    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('durationchange', remember);
    audio.addEventListener('timeupdate', tick);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);
    playing.add(audio);
    return () => {
      audio.pause();
      releaseAudio(audio);
      playing.delete(audio);
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('durationchange', remember);
      audio.removeEventListener('timeupdate', tick);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
    };
  }, [url, start, duration]);

  useEffect(() => {
    if (!active) return;
    let frame = 0;
    const follow = () => {
      const audio = audioRef.current;
      if (audio) setAt(audio.currentTime);
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [active]);

  useEffect(() => {
    const wave = waveRef.current;
    if (!wave) return;
    const fit = () => {
      const count = barCount(wave.clientWidth);
      if (!count) return;
      setBars((current) => current.length === count ? current : waveHeights(url, count));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(wave);
    return () => observer.disconnect();
  }, [url]);

  const total = length();
  const offset = Math.max(0, at - start);
  const ratio = total ? Math.min(1, offset / total) : 0;
  const lit = Math.round(ratio * bars.length);
  const moved = active || offset > 0.05;

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      setActive(false);
      return;
    }
    const token = claimAudio(audio);
    const span = length();
    const lost = !Number.isFinite(audio.currentTime) || audio.currentTime > 1e6;
    const needsRewind = lost || audio.currentTime < start || (span > 0 && audio.currentTime >= start + span - 0.05);
    const begin = () => {
      if (token !== playGeneration || currentAudio !== audio) return;
      audio.playbackRate = rateRef.current;
      void audio.play().then(() => {
        if (token !== playGeneration || currentAudio !== audio) {
          audio.pause();
          setActive(false);
          return;
        }
        setActive(true);
      }).catch(() => setActive(false));
    };
    if (needsRewind && Math.abs(audio.currentTime - start) > 0.05) {
      const go = () => {
        audio.removeEventListener('seeked', go);
        begin();
      };
      audio.addEventListener('seeked', go);
      try { audio.currentTime = start; } catch { begin(); }
      return;
    }
    begin();
  };

  const cycle = () => {
    const next = nextRate(rateRef.current);
    rateRef.current = next;
    setRate(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const seek = (event: ReactMouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    const span = length();
    if (!audio || !span) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const next = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    audio.currentTime = start + next * span;
    setAt(audio.currentTime);
  };

  return (
    <div className="relative flex w-full min-w-0 items-center gap-3 rounded-full bg-[#f5f4fa] py-[7px] pr-3.5 pl-[7px]">
      <audio ref={audioRef} src={media} preload="metadata" className="pointer-events-none absolute h-px w-px opacity-0" />
      <button type="button" aria-label={active ? 'Pausar' : 'Reproduzir'} onClick={toggle} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#6644e0] text-white shadow-[0_6px_14px_-6px_rgba(102,68,224,0.7)] transition hover:scale-[1.06] hover:bg-[#4f33b8]">
        {active ? (
          <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" /><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" /></svg>
        ) : (
          <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="currentColor" /></svg>
        )}
      </button>
      <div ref={waveRef} className="relative flex h-[30px] min-w-[140px] flex-1 cursor-pointer items-center" onClick={seek}>
        <span className="flex h-[30px] w-full items-center gap-0.5 overflow-hidden">
          {bars.map((height, index) => (
            <i key={index} className={`block w-[3px] shrink-0 rounded-sm ${index < lit ? 'bg-[#6644e0]' : 'bg-[#d9ccff]'}`} style={{ height }} />
          ))}
        </span>
        <span className="pointer-events-none absolute top-px bottom-px z-[1] w-0.5 rounded-sm bg-[#4600f3] shadow-[0_0_0_2px_#fff]" style={{ left: `${ratio * 100}%`, opacity: moved ? 1 : 0 }} />
      </div>
      <span className="min-w-8 shrink-0 text-right text-[12.5px] font-bold text-[#4a4560] tabular-nums">{clock(moved ? offset : total)}</span>
      <button type="button" aria-label="Velocidade" onClick={cycle} className="h-6 min-w-[34px] shrink-0 rounded-full bg-white px-2 text-[11.5px] font-extrabold text-[#4f33b8] shadow-[0_1px_2px_rgba(31,27,46,0.06),0_4px_10px_-4px_rgba(31,27,46,0.16)]">{rateLabel(rate)}</button>
      {onRemove ? <button type="button" aria-label="Remover áudio" onClick={onRemove} className="grid h-6 w-6 shrink-0 place-items-center text-[16px] leading-none text-[#1f1b2e]">×</button> : null}
    </div>
  );
};
