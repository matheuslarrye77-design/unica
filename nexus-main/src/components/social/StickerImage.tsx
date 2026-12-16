import { cacheStickerUrl, stickerFileUrl } from '@/lib/stickers';
import { useEffect, useState, type FC } from 'react';

export const StickerImage: FC<{ url: string; alt?: string; className?: string }> = ({ url, alt = '', className }) => {
  const [src, setSrc] = useState(url);
  useEffect(() => {
    let cancel = false;
    let local = '';
    setSrc(url);
    void stickerFileUrl(url).then((next) => {
      if (cancel || !next) {
        void cacheStickerUrl(url).catch(() => undefined);
        return;
      }
      local = next;
      setSrc(next);
    }).catch(() => undefined);
    return () => {
      cancel = true;
      if (local) URL.revokeObjectURL(local);
    };
  }, [url]);
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      draggable={false}
      onLoad={() => { if (src === url) void cacheStickerUrl(url).catch(() => undefined); }}
      onError={() => {
        if (src !== url) return;
        const fresh = `${url}${url.includes('?') ? '&' : '?'}r=${Date.now()}`;
        setSrc(fresh);
      }}
    />
  );
};
