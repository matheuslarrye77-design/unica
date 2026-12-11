import { type FC, type PointerEvent as ReactPointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clipToWavFile } from '@/lib/audioClip';

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function clock(seconds: number) {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  return `${minutes}:${rest < 10 ? '0' : ''}${rest.toFixed(1)}`;
}

function pill(seconds: number) {
  if (seconds >= 60) return clock(seconds).replace(/\.\d$/, '');
  return `${seconds.toFixed(1).replace('.', ',')} s`;
}

function peaksOf(buffer: AudioBuffer, bars: number) {
  const count = Math.max(1, bars);
  const data = buffer.getChannelData(0);
  const block = Math.floor(data.length / count);
  const step = Math.max(1, Math.floor(block / 150));
  const peaks = new Array<number>(count);
  let max = 0;
  for (let index = 0; index < count; index += 1) {
    let peak = 0;
    const from = index * block;
    const to = index === count - 1 ? data.length : (index + 1) * block;
    for (let cursor = from; cursor < to; cursor += step) {
      const value = Math.abs(data[cursor] ?? 0);
      if (value > peak) peak = value;
    }
    peaks[index] = peak;
    if (peak > max) max = peak;
  }
  return peaks.map((peak) => (max ? peak / max : 0));
}

export const AudioTrim: FC<{ file: File; onCancel: () => void; onConfirm: (file: File, clip: { start: number; duration: number }) => void }> = ({ file, onCancel, onConfirm }) => {
  const waveRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const playRef = useRef<HTMLButtonElement>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const bufferRef = useRef<AudioBuffer | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const frameRef = useRef(0);
  const startedRef = useRef(0);
  const startRef = useRef(0);
  const endRef = useRef(0);
  const headRef = useRef(-1);
  const peaksRef = useRef<number[]>([]);
  const [duration, setDuration] = useState(0);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    startRef.current = start;
    endRef.current = end;
  }, [start, end]);

  useEffect(() => {
    const context = new AudioContext();
    contextRef.current = context;
    let cancel = false;
    void file.arrayBuffer()
      .then((bytes) => context.decodeAudioData(bytes.slice(0)))
      .then((buffer) => {
        if (cancel) return;
        bufferRef.current = buffer;
        setDuration(buffer.duration);
        setStart(0);
        setEnd(buffer.duration);
        startRef.current = 0;
        endRef.current = buffer.duration;
      })
      .catch(() => {
        if (!cancel) setError('Não foi possível ler este áudio. Tente outro arquivo.');
      });
    return () => {
      cancel = true;
      cancelAnimationFrame(frameRef.current);
      const source = sourceRef.current;
      sourceRef.current = null;
      if (source) {
        try { source.stop(); } catch { /* a reprodução já tinha parado */ }
      }
      void context.close();
      contextRef.current = null;
      bufferRef.current = null;
    };
  }, [file]);

  function draw() {
    const wave = waveRef.current;
    const canvas = canvasRef.current;
    const fill = fillRef.current;
    const buffer = bufferRef.current;
    const context = canvas?.getContext('2d');
    if (!wave || !canvas || !context || !buffer || !fill) return;
    const width = wave.clientWidth;
    const height = wave.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const from = startRef.current;
    const to = endRef.current;
    const total = buffer.duration || 1;
    const span = Math.max(0.05, to - from);
    const audioWidth = ((to - from) / total) * width;
    const box = Math.max(audioWidth, 44);
    const left = clamp((from / total) * width - (box - audioWidth) / 2, 0, Math.max(0, width - box));
    const right = left + box;
    fill.style.left = `${left}px`;
    fill.style.width = `${box}px`;
    const selection = wave.querySelector<HTMLElement>('[data-sel]');
    if (selection) {
      selection.style.left = `${left}px`;
      selection.style.width = `${box}px`;
      selection.classList.toggle('is-narrow', audioWidth < 70);
    }
    const head = headRef.current;
    const played = head >= 0 ? (head - from) / span : -1;
    fill.style.setProperty('--r', played >= 0 ? `${100 - played * 100}%` : '100%');
    const count = peaksRef.current.length;
    const bars = peaksRef.current;
    for (let index = 0; index < count; index += 1) {
      const x = index * 7 + 3.5;
      const bar = Math.max(5, ((bars[index] ?? 0) ** 0.7) * (height - 30));
      const inside = x >= left && x <= right;
      const done = inside && played >= 0 && (x - left) / Math.max(1, right - left) <= played;
      context.fillStyle = !inside ? '#d6d2e6' : done ? '#fff' : '#6a3de0';
      context.beginPath();
      context.roundRect(index * 7 + 2, (height - bar) / 2, 3, bar, 1.5);
      context.fill();
    }
  }

  useLayoutEffect(() => {
    const wave = waveRef.current;
    const buffer = bufferRef.current;
    if (!wave || !buffer || duration <= 0) return;
    const count = Math.max(1, Math.floor(wave.clientWidth / 7));
    setPeaks((current) => (current.length === count ? current : peaksOf(buffer, count)));
  }, [duration]);

  useLayoutEffect(() => {
    peaksRef.current = peaks;
    draw();
  });

  useEffect(() => {
    const wave = waveRef.current;
    if (!wave || duration <= 0) return;
    const observer = new ResizeObserver(() => {
      const buffer = bufferRef.current;
      if (!buffer) return;
      const count = Math.max(1, Math.floor(wave.clientWidth / 7));
      setPeaks((current) => (current.length === count ? current : peaksOf(buffer, count)));
    });
    observer.observe(wave);
    return () => observer.disconnect();
  }, [duration]);

  useEffect(() => {
    if (duration > 0) playRef.current?.focus();
  }, [duration]);

  function stop() {
    cancelAnimationFrame(frameRef.current);
    const source = sourceRef.current;
    sourceRef.current = null;
    if (source) {
      try { source.stop(); } catch { /* a reprodução já tinha parado */ }
    }
    headRef.current = -1;
    setPlaying(false);
    const fill = fillRef.current;
    if (fill) fill.style.setProperty('--r', '100%');
    draw();
  }

  function tick() {
    const context = contextRef.current;
    if (!context || !sourceRef.current) return;
    const span = Math.max(0.05, endRef.current - startRef.current);
    headRef.current = startRef.current + ((context.currentTime - startedRef.current) % span);
    draw();
    frameRef.current = requestAnimationFrame(tick);
  }

  function play() {
    const context = contextRef.current;
    const buffer = bufferRef.current;
    if (!context || !buffer || endRef.current <= startRef.current) return;
    if (sourceRef.current) {
      stop();
      return;
    }
    void context.resume();
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = startRef.current;
    source.loopEnd = Math.max(startRef.current + 0.05, endRef.current);
    source.connect(context.destination);
    source.start(0, startRef.current);
    sourceRef.current = source;
    startedRef.current = context.currentTime;
    setPlaying(true);
    tick();
  }

  function drag(mode: 'l' | 'r' | 'm', event: ReactPointerEvent<HTMLElement>) {
    if (duration <= 0) return;
    event.preventDefault();
    event.stopPropagation();
    stop();
    const node = event.currentTarget;
    node.setPointerCapture(event.pointerId);
    const originX = event.clientX;
    const originStart = startRef.current;
    const originEnd = endRef.current;
    const width = waveRef.current?.clientWidth || 1;
    const min = Math.min(1, duration);
    const move = (pointer: PointerEvent) => {
      const delta = ((pointer.clientX - originX) / width) * duration;
      if (mode === 'l') {
        const next = clamp(originStart + delta, 0, originEnd - min);
        startRef.current = next;
        setStart(next);
      } else if (mode === 'r') {
        const next = clamp(originEnd + delta, originStart + min, duration);
        endRef.current = next;
        setEnd(next);
      } else {
        const length = originEnd - originStart;
        const next = clamp(originStart + delta, 0, Math.max(0, duration - length));
        startRef.current = next;
        endRef.current = next + length;
        setStart(next);
        setEnd(next + length);
      }
    };
    const up = () => {
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', up);
    };
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', up);
  }

  function nudge(mode: 'l' | 'r', event: React.KeyboardEvent<HTMLElement>) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step || duration <= 0) return;
    event.preventDefault();
    stop();
    const amount = step * (event.shiftKey ? 1 : 0.1);
    const min = Math.min(1, duration);
    if (mode === 'l') {
      const next = clamp(start + amount, 0, end - min);
      startRef.current = next;
      setStart(next);
    } else {
      const next = clamp(end + amount, start + min, duration);
      endRef.current = next;
      setEnd(next);
    }
  }

  function place(event: ReactPointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('[data-sel]') || duration <= 0) return;
    const rect = waveRef.current?.getBoundingClientRect();
    if (!rect?.width) return;
    const point = ((event.clientX - rect.left) / rect.width) * duration;
    const length = endRef.current - startRef.current;
    stop();
    const next = clamp(point - length / 2, 0, Math.max(0, duration - length));
    startRef.current = next;
    endRef.current = next + length;
    setStart(next);
    setEnd(next + length);
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        stop();
        onCancel();
      } else if (event.key === ' ' && document.activeElement?.tagName !== 'BUTTON') {
        event.preventDefault();
        play();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  async function confirm() {
    const buffer = bufferRef.current;
    if (!buffer || busy || end <= start) return;
    stop();
    setBusy(true);
    setError('');
    const span = end - start;
    const full = start < 0.35 && Math.abs(span - buffer.duration) < 0.35;
    try {
      if (full) {
        onConfirm(file, { start: 0, duration: buffer.duration });
        return;
      }
      const trimmed = await clipToWavFile(file.name, buffer, start, span);
      onConfirm(trimmed.file, { start: 0, duration: trimmed.duration });
    } catch {
      setError('Não foi possível recortar este trecho.');
      setBusy(false);
    }
  }

  const ready = duration > 0 && end > start && !error;

  return createPortal(
    <div data-journal-overlay className="pointer-events-auto fixed inset-0 z-[80] grid place-items-center bg-[rgba(20,16,40,0.45)] p-4 backdrop-blur-[6px]" style={{ pointerEvents: 'auto', zIndex: 120 }} onPointerDown={(event) => { if (event.target === event.currentTarget) { stop(); onCancel(); } }}>
      <div role="dialog" aria-modal="true" aria-labelledby="cortar-audio" className="pointer-events-auto w-full max-w-[460px] rounded-[28px] bg-white p-6 text-[#151226] shadow-[0_30px_80px_-20px_rgba(40,20,120,0.45)]" style={{ pointerEvents: 'auto', animation: 'unica-trim-pop .22s cubic-bezier(.2,.9,.3,1.2)' }} onPointerDown={(event) => event.stopPropagation()}>
        <style>{'@keyframes unica-trim-pop{from{opacity:0;transform:scale(.94) translateY(8px)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){[role="dialog"]{animation:none!important}}[data-sel].is-narrow .ch-l,[data-sel].is-narrow .ch-r{width:calc(50% + 8px)}[data-sel].is-narrow .ch-l{left:-8px}[data-sel].is-narrow .ch-r{right:-8px}'}</style>
        <div className="grid grid-cols-[36px_1fr_36px] items-center">
          <h2 id="cortar-audio" className="col-start-2 m-0 text-center text-[20px] font-extrabold tracking-tight">Cortar áudio</h2>
          <button type="button" aria-label="Fechar" className="col-start-3 grid h-9 w-9 place-items-center rounded-full text-[#7a7690] hover:bg-[#f4f2fd]" onClick={() => { stop(); onCancel(); }}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 3l10 10M13 3L3 13" /></svg>
          </button>
        </div>
        <p className="mb-4 mt-1 text-center text-[13.5px] text-[#7a7690]">Toque fora da seleção para mover o trecho.</p>
        <div className="mb-3.5 flex items-center justify-between">
          <span className="rounded-full bg-[#f4f2fd] px-3 py-1 text-[13.5px] font-bold tabular-nums text-[#6a3de0]">{duration > 0 ? pill(Math.max(0, end - start)) : '…'}</span>
          <button ref={playRef} type="button" aria-label={playing ? 'Pausar' : 'Ouvir trecho'} disabled={!ready} className="grid h-[46px] w-[46px] place-items-center rounded-full bg-[#6a3de0] text-white shadow-[0_10px_24px_-8px_#6a3de0] hover:bg-[#5530c4] disabled:opacity-40" onClick={play}>
            {playing ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4.5" height="14" rx="1.5" /><rect x="13.5" y="5" width="4.5" height="14" rx="1.5" /></svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 001.5.9l11-6.5a1 1 0 000-1.8l-11-6.5A1 1 0 008 5.5z" /></svg>
            )}
          </button>
        </div>
        <div className="px-3 pt-[18px]">
          <div ref={waveRef} className="relative h-[88px] touch-none select-none" onPointerDown={place}>
            <div ref={fillRef} className="pointer-events-none absolute top-0 bottom-0 rounded-[14px]" style={{ background: 'linear-gradient(180deg,#b79cff 0%,#7c4df0 55%,#4f2bd6 100%)', clipPath: 'inset(0 var(--r,100%) 0 0)' }} />
            <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
            <div data-sel className="absolute top-0 bottom-0 cursor-grab rounded-[14px] border-[3px] border-[#6a3de0] bg-[color-mix(in_srgb,#6a3de0_8%,transparent)] active:cursor-grabbing" onPointerDown={(event) => drag('m', event)}>
              <div className="ch-l absolute -top-1 -bottom-1 -left-4 w-7 cursor-ew-resize rounded-[14px]" role="slider" tabIndex={0} aria-label="Início do trecho" aria-valuetext={clock(start)} onPointerDown={(event) => drag('l', event)} onKeyDown={(event) => nudge('l', event)} />
              <div className="ch-r absolute -top-1 -right-4 -bottom-1 w-7 cursor-ew-resize rounded-[14px]" role="slider" tabIndex={0} aria-label="Fim do trecho" aria-valuetext={clock(end)} onPointerDown={(event) => drag('r', event)} onKeyDown={(event) => nudge('r', event)} />
            </div>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between px-2 text-[13.5px] font-bold tabular-nums text-[#7a7690]">
          <span>{clock(start)}</span>
          <span>{clock(end)}</span>
        </div>
        {error ? <p className="mt-3 text-sm text-[#9D174D]">{error}</p> : null}
        <div className="mt-5 flex justify-end gap-2.5 border-t border-[#ececf4] pt-[18px]">
          <button type="button" className="h-12 px-4 text-base font-bold text-[#7a7690]" onClick={() => { stop(); onCancel(); }}>Cancelar</button>
          <button type="button" disabled={!ready || busy} className="h-12 rounded-[14px] bg-[#6a3de0] px-5 text-base font-bold text-white shadow-[0_8px_20px_-8px_#6a3de0] hover:bg-[#5530c4] disabled:opacity-40" onClick={() => void confirm()}>{busy ? 'Recortando...' : 'Usar este trecho'}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
