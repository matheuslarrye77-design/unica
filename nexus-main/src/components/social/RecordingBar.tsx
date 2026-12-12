import { useEffect, useRef, useState, type FC } from 'react';

export const RecordingBar: FC<{ onDiscard: () => void; onStop?: () => void }> = ({ onDiscard, onStop }) => {
  const bar = useRef<HTMLDivElement>(null);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    bar.current?.scrollIntoView({ block: 'center', inline: 'nearest' });
  }, []);
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return (
    <div ref={bar} className="rec-bar w-full" role="status" aria-live="polite">
      <button type="button" className="rec-trash" aria-label="Descartar gravação" onClick={onDiscard}>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
      </button>
      <span className="rec-dot" />
      <span className="rec-time">{clock}</span>
      <div className="rec-wave" aria-hidden>{Array.from({ length: 72 }, (_, index) => <i key={index} style={{ animationDelay: `${(index % 9) * 0.11}s` }} />)}</div>
      <span className="rec-label">Gravando…</span>
      {onStop ? (
        <button type="button" className="rec-trash" aria-label="Parar gravação" onClick={onStop}>
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect width="12" height="12" rx="2" fill="currentColor" /></svg>
        </button>
      ) : null}
    </div>
  );
};
