import { PageFrame } from '@/components/shell/PageFrame';
import { useEffect, useState, type FC } from 'react';

export const FeedbacksChatPage: FC = () => {
  const [trimOpen, setTrimOpen] = useState(false);
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; open?: boolean } | null;
      if (!data || data.type !== 'unica-trim') return;
      setTrimOpen(Boolean(data.open));
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      setTrimOpen(false);
    };
  }, []);
  return (
    <PageFrame bleed>
      {trimOpen ? <div className="fixed inset-0 z-[45] bg-slate-900/25 backdrop-blur-md" aria-hidden="true" /> : null}
      <iframe title="Feedbacks" src="/feedbacks.html?v=29" className={`block h-full w-full border-0 bg-white ${trimOpen ? 'relative z-[60]' : ''}`} />
    </PageFrame>
  );
};
