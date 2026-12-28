import { useEffect, useLayoutEffect, useRef, useState, type FC, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { photoSrc } from '@/lib/photoSrc';

function rememberRatio(event: SyntheticEvent<HTMLImageElement | HTMLVideoElement>, setRatio: (value: string) => void) {
  const media = event.currentTarget;
  const width = media instanceof HTMLVideoElement ? media.videoWidth : media.naturalWidth;
  const height = media instanceof HTMLVideoElement ? media.videoHeight : media.naturalHeight;
  if (width > 0 && height > 0) setRatio(`${width} / ${height}`);
}

export const ZoomImage: FC<{ src: string; alt?: string; className?: string; natural?: boolean }> = ({ src, alt = '', className, natural = false }) => {
  const photo = photoSrc(src);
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
        <img src={photo} alt={alt} className={className} style={natural && ratio ? { aspectRatio: ratio, width: '100%', height: 'auto', maxHeight: 'none', objectFit: 'contain' } : undefined} onLoad={(event) => { if (natural) rememberRatio(event, setRatio); }} />
      </button>
      {open ? (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-black/80 p-6" onClick={() => setOpen(false)} role="dialog" aria-modal="true">
          <img src={photo} alt={alt} className="max-h-[90vh] max-w-[92vw] object-contain" />
        </div>
      ) : null}
    </>
  );
};

export const FeedPhoto: FC<{ src: string; alt?: string; className?: string; passive?: boolean }> = ({ src, alt = '', className = '', passive = false }) => {
  const photoSrcUrl = photoSrc(src);
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [limited, setLimited] = useState(false);
  const [failed, setFailed] = useState(false);
  const frame = useRef<HTMLElement | null>(null);
  const photo = useRef<HTMLImageElement | null>(null);
  const bindFrame = (node: HTMLElement | null) => { frame.current = node; };
  const portrait = Boolean(size && size.h / size.w > 1.02);

  useEffect(() => {
    setFailed(false);
    setSize(null);
    setLimited(false);
    const img = photo.current;
    if (!img) return;
    if (img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      setSize({ w: img.naturalWidth, h: img.naturalHeight });
    }
  }, [photoSrcUrl]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useLayoutEffect(() => {
    const node = frame.current;
    if (!node || !size) return;
    const measure = () => {
      const box = node.getBoundingClientRect();
      if (box.width < 2 || box.height < 2 || size.w < 1 || size.h < 1) return;
      const scale = Math.max(box.width / size.w, box.height / size.h);
      const shownWidth = box.width / scale;
      const shownHeight = box.height / scale;
      setLimited(size.w - shownWidth > 24 || size.h - shownHeight > 24);
    };
    measure();
    const frameId = requestAnimationFrame(measure);
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => {
      cancelAnimationFrame(frameId);
      observer.disconnect();
    };
  }, [size, photoSrcUrl, portrait]);

  function remember(img: HTMLImageElement) {
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      setSize((current) => (current && current.w === img.naturalWidth && current.h === img.naturalHeight ? current : { w: img.naturalWidth, h: img.naturalHeight }));
    }
  }

  if (failed) {
    return <p className={`rounded-xl bg-[#f6f3ff] px-3 py-3 text-sm text-[#6b6580] ${className}`.trim()}>Não foi possível carregar esta foto.</p>;
  }
  const picture = (
    <>
      <img src={photoSrcUrl} alt="" aria-hidden draggable={false} className="feed-frame-blur" />
      <img
        src={photoSrcUrl}
        alt={passive ? alt : ''}
        draggable={false}
        className="feed-frame-photo"
        loading="lazy"
        decoding="async"
        ref={photo}
        onLoad={(event) => remember(event.currentTarget)}
        onError={() => setFailed(true)}
      />
      {limited ? <span className="feed-frame-more">Ver imagem completa</span> : null}
    </>
  );

  return (
    <>
      {passive ? (
        <div ref={bindFrame} className={`feed-frame ${className}`.trim()} data-ready={size ? 'true' : 'false'} data-portrait={portrait ? 'true' : 'false'}>
          {picture}
        </div>
      ) : (
        <button
          ref={bindFrame}
          type="button"
          className={`feed-frame ${className}`.trim()}
          data-ready={size ? 'true' : 'false'}
          data-portrait={portrait ? 'true' : 'false'}
          aria-label={limited ? 'Ver imagem completa' : `Ampliar ${alt || 'imagem'}`}
          onClick={() => setOpen(true)}
        >
          {picture}
        </button>
      )}
      {open ? createPortal(
        <div className="fixed inset-0 z-[90] grid place-items-center bg-black/80 p-6" onClick={() => setOpen(false)} role="dialog" aria-modal="true" aria-label="Imagem completa">
          <button type="button" className="absolute right-4 top-4 rounded-full bg-white/90 px-3 py-1.5 text-sm font-semibold text-[#1f1b2e]" onClick={() => setOpen(false)}>Fechar</button>
          <img src={photoSrcUrl} alt={alt || 'Imagem completa'} className="max-h-[90vh] max-w-[92vw] object-contain" onClick={(event) => event.stopPropagation()} />
        </div>,
        document.body,
      ) : null}
    </>
  );
};

export const NaturalImage: FC<{ src: string; alt?: string; className?: string }> = ({ src, alt = '', className = 'block w-full max-w-full rounded-xl' }) => {
  const photo = photoSrc(src);
  const [ratio, setRatio] = useState('');
  return <img src={photo} alt={alt} className={className} style={ratio ? { aspectRatio: ratio, width: '100%', height: 'auto', maxHeight: 'none', objectFit: 'contain' } : { width: '100%', height: 'auto', maxHeight: 'none' }} onLoad={(event) => rememberRatio(event, setRatio)} />;
};

export const FrameVideo: FC<{ src: string; className?: string }> = ({ src, className = 'block w-full max-w-full rounded-xl bg-black' }) => {
  const photo = photoSrc(src);
  const [ratio, setRatio] = useState('');
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <a href={photo} className="inline-flex w-full items-center justify-center rounded-xl bg-[#1f1b2e] px-3 py-6 text-sm font-semibold text-white">Abrir vídeo</a>;
  }
  return (
    <video
      key={photo}
      src={photo}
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
  useEffect(() => {
    if (open === null) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(null);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (images.length === 0) return null;

  if (images.length === 1) {
    return <div className="mt-3"><FeedPhoto src={images[0]} className="rounded-[12px]" /></div>;
  }

  return (
    <>
      <div className="mt-3 grid grid-cols-2 gap-1">
        {images.map((src, index) => (
          <button key={`${src}-${index}`} type="button" aria-label="Ampliar imagem" className="block w-full min-w-0" onClick={() => setOpen(index)}>
            <FeedPhoto passive src={src} className="rounded-[12px]" />
          </button>
        ))}
      </div>
      {open !== null ? createPortal(
        <div className="fixed inset-0 z-[90] grid place-items-center bg-black/80 p-6" onClick={() => setOpen(null)} role="dialog" aria-modal="true" aria-label="Imagem completa">
          <button type="button" className="absolute right-4 top-4 rounded-full bg-white/90 px-3 py-1.5 text-sm font-semibold text-[#1f1b2e]" onClick={() => setOpen(null)}>Fechar</button>
          <img src={photoSrc(images[open])} alt="" className="max-h-[90vh] max-w-[92vw] object-contain" onClick={(event) => event.stopPropagation()} />
        </div>,
        document.body,
      ) : null}
    </>
  );
};
