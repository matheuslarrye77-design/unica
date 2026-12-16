import { useEffect, useState, type FC, type SyntheticEvent } from 'react';

function rememberRatio(event: SyntheticEvent<HTMLImageElement | HTMLVideoElement>, setRatio: (value: string) => void) {
  const media = event.currentTarget;
  const width = media instanceof HTMLVideoElement ? media.videoWidth : media.naturalWidth;
  const height = media instanceof HTMLVideoElement ? media.videoHeight : media.naturalHeight;
  if (width > 0 && height > 0) setRatio(`${width} / ${height}`);
}

export const ZoomImage: FC<{ src: string; alt?: string; className?: string; natural?: boolean }> = ({ src, alt = '', className, natural = false }) => {
  const [open, setOpen] = useState(false);
  const [ratio, setRatio] = useState('');
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  return (
    <>
      <button type="button" className="block h-auto w-full min-w-0 max-w-full text-left" aria-label={`Ampliar ${alt || 'imagem'}`} onClick={() => setOpen(true)}>
        <img src={src} alt={alt} className={className} style={natural && ratio ? { aspectRatio: ratio, width: '100%', height: 'auto', maxHeight: 'none', objectFit: 'contain' } : undefined} onLoad={(event) => { if (natural) rememberRatio(event, setRatio); }} />
      </button>
      {open ? (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-black/80 p-6" onClick={() => setOpen(false)} role="dialog" aria-modal="true">
          <img src={src} alt={alt} className="max-h-[90vh] max-w-[92vw] object-contain" />
        </div>
      ) : null}
    </>
  );
};

export const NaturalImage: FC<{ src: string; alt?: string; className?: string }> = ({ src, alt = '', className = 'block w-full max-w-full rounded-xl' }) => {
  const [ratio, setRatio] = useState('');
  return <img src={src} alt={alt} className={className} style={ratio ? { aspectRatio: ratio, width: '100%', height: 'auto', maxHeight: 'none', objectFit: 'contain' } : { width: '100%', height: 'auto', maxHeight: 'none' }} onLoad={(event) => rememberRatio(event, setRatio)} />;
};

export const FrameVideo: FC<{ src: string; className?: string }> = ({ src, className = 'block w-full max-w-full rounded-xl bg-black' }) => {
  const [ratio, setRatio] = useState('');
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <a href={src} className="inline-flex w-full items-center justify-center rounded-xl bg-[#1f1b2e] px-3 py-6 text-sm font-semibold text-white">Abrir vídeo</a>;
  }
  return (
    <video
      key={src}
      src={src}
      controls
      playsInline
      preload="auto"
      className={className}
      style={{ width: '100%', height: 'auto', maxHeight: 'none', objectFit: 'contain', aspectRatio: ratio || undefined }}
      onLoadedMetadata={(event) => {
        rememberRatio(event, setRatio);
        const video = event.currentTarget;
        if (video.currentTime < 0.001 && video.duration > 0.05) {
          try { video.currentTime = 0.001; } catch { /* o navegador ainda não aceita o salto */ }
        }
      }}
      onError={() => setFailed(true)}
    />
  );
};

export const PhotoGallery: FC<{ images: string[] }> = ({ images }) => {
  const [open, setOpen] = useState<number | null>(null);
  if (images.length === 0) return null;

  return (
    <>
      <div className={`mt-3 grid gap-1 ${images.length === 1 ? 'grid-cols-1' : 'grid-cols-2 overflow-hidden rounded-[12px]'}`}>
        {images.map((src, index) => (
          <button key={`${src}-${index}`} type="button" aria-label="Ampliar imagem" className={images.length === 1 ? 'block w-full' : 'relative h-40 w-full overflow-hidden bg-[#F6F4FC]'} onClick={() => setOpen(index)}>
            <img src={src} alt="" className={images.length === 1 ? 'block h-auto w-full min-w-0 rounded-[12px]' : 'h-full w-full object-cover'} />
          </button>
        ))}
      </div>
      {open !== null ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4" onClick={() => setOpen(null)}>
          <img src={images[open]} alt="" className="max-h-[85vh] max-w-full rounded-xl object-contain" />
        </div>
      ) : null}
    </>
  );
};
