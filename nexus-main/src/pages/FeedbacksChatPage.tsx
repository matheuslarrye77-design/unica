import { PageFrame } from '@/components/shell/PageFrame';
import { usePageSearch } from '@/lib/pageSearchContext';
import { useEffect, useRef, useState, type FC } from 'react';

type ViewState = { src: string; index: number; total: number };

export const FeedbacksChatPage: FC = () => {
  const frame = useRef<HTMLIFrameElement>(null);
  const [trimOpen, setTrimOpen] = useState(false);
  const [view, setView] = useState<ViewState | null>(null);
  const { query } = usePageSearch();

  useEffect(() => {
    const send = () => frame.current?.contentWindow?.postMessage({ type: 'unica-search', query }, window.location.origin);
    send();
    const node = frame.current;
    node?.addEventListener('load', send);
    return () => node?.removeEventListener('load', send);
  }, [query]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; open?: boolean; src?: string; index?: number; total?: number } | null;
      if (!data) return;
      if (data.type === 'unica-trim') setTrimOpen(Boolean(data.open));
      if (data.type === 'unica-view') {
        if (data.open && data.src) setView({ src: data.src, index: data.index || 0, total: data.total || 1 });
        else setView(null);
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      setTrimOpen(false);
      setView(null);
    };
  }, []);

  const nav = (dir: 'prev' | 'next' | 'close') => {
    frame.current?.contentWindow?.postMessage({ type: 'unica-view-nav', dir }, window.location.origin);
  };

  useEffect(() => {
    if (!view) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') nav('close');
      if (event.key === 'ArrowLeft' && view.total > 1) nav('prev');
      if (event.key === 'ArrowRight' && view.total > 1) nav('next');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view]);

  return (
    <PageFrame bleed>
      {trimOpen ? <div className="fixed inset-0 z-[45] bg-slate-900/25 backdrop-blur-md" aria-hidden="true" /> : null}
      <iframe ref={frame} title="Feedbacks" src="/feedbacks.html?v=67" className={`block h-full w-full border-0 bg-white ${trimOpen ? 'relative z-[60]' : ''}`} />
      {view ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[rgba(20,16,36,0.9)]" onMouseDown={(event) => { if (event.target === event.currentTarget) nav('close'); }}>
          <button type="button" aria-label="Fechar" onClick={() => nav('close')} className="absolute top-[18px] right-[18px] grid h-11 w-11 place-items-center rounded-full bg-white/95 text-[24px] leading-none text-[#4a4560] shadow-[0_8px_20px_rgba(0,0,0,0.3)]">×</button>
          {view.total > 1 ? <button type="button" aria-label="Anterior" onClick={() => nav('prev')} className="absolute top-1/2 left-[18px] grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/95 text-[22px] text-[#6644e0] shadow-[0_8px_20px_rgba(0,0,0,0.3)]">‹</button> : null}
          <img src={view.src} alt="" className="rounded-[18px] object-contain shadow-[0_30px_80px_rgba(0,0,0,0.5)]" style={{ width: 'min(92vw, 1100px)', height: '86vh', maxWidth: 'min(92vw, 1100px)', maxHeight: '86vh', transition: 'none', animation: 'none', transform: 'none' }} />
          {view.total > 1 ? <button type="button" aria-label="Próxima" onClick={() => nav('next')} className="absolute top-1/2 right-[18px] grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/95 text-[22px] text-[#6644e0] shadow-[0_8px_20px_rgba(0,0,0,0.3)]">›</button> : null}
          {view.total > 1 ? <div className="absolute bottom-[22px] left-1/2 -translate-x-1/2 rounded-full bg-white/95 px-4 py-1.5 text-[13px] font-bold">{view.index + 1} / {view.total}</div> : null}
        </div>
      ) : null}
    </PageFrame>
  );
};
