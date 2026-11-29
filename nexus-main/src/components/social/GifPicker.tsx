import { useEffect, useRef, useState, type FC } from 'react';
import { searchGifs, type GifHit } from '@/lib/gifs';

function messageFor(error: unknown) {
  const code = error instanceof Error ? error.message : '';
  if (code === 'config') return 'A galeria de GIFs não está disponível.';
  if (code === 'rate') return 'Muitas buscas agora. Tente de novo em instantes.';
  if (code === 'query') return 'Use apenas letras e números na busca.';
  return 'Não foi possível buscar GIFs.';
}

export const GifPicker: FC<{ onPick: (url: string) => void }> = ({ onPick }) => {
  const [query, setQuery] = useState('');
  const [gifs, setGifs] = useState<GifHit[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'empty' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const requestId = useRef(0);
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    const term = query.trim();
    if (!term) {
      requestId.current += 1;
      setGifs([]);
      setStatus('idle');
      setMessage('');
      return;
    }
    const ticket = ++requestId.current;
    const handle = window.setTimeout(() => {
      setStatus('loading');
      void searchGifs(term).then((items) => {
        if (ticket !== requestId.current) return;
        setGifs(items);
        setStatus(items.length ? 'ready' : 'empty');
      }).catch((error: unknown) => {
        if (ticket !== requestId.current) return;
        setGifs([]);
        setStatus('error');
        setMessage(messageFor(error));
      });
    }, 350);
    return () => window.clearTimeout(handle);
  }, [query]);

  function choose(item: { url: string; title?: string }) {
    if (picking) return;
    setPicking(true);
    onPick(item.url);
  }

  return (
    <>
      <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar GIF: risada, meme, comemoração" aria-label="Buscar GIF" className="mb-2 h-9 w-full shrink-0 rounded-lg border border-[#EFE6F4] px-2 text-[13px]" />
      {status === 'idle' ? <p className="px-1 py-3 text-center text-[12px] text-[#8A7C98]">Busque um GIF pelo nome.</p> : null}
      {status === 'loading' ? <p className="px-1 py-3 text-center text-[12px] text-[#8A7C98]">Buscando GIFs...</p> : null}
      {status === 'empty' ? <p className="px-1 py-3 text-center text-[12px] text-[#8A7C98]">Nenhum GIF encontrado.</p> : null}
      {status === 'error' ? <p className="px-1 py-3 text-center text-[12px] text-[#8A7C98]">{message}</p> : null}
      {status === 'ready' ? (
        <div className="grid grid-cols-[repeat(auto-fill,3.5rem)] justify-start gap-1.5">
          {gifs.map((item) => (
            <button key={item.id} type="button" className="h-14 w-14 overflow-hidden rounded-xl bg-[#FBF7FD] disabled:opacity-60" disabled={picking} onClick={() => choose(item)} aria-label={item.title}>
              <img src={item.preview} alt={item.title} className="h-full w-full object-contain" />
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
};
