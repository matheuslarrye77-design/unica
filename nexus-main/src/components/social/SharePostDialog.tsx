import { Dialog, DialogContent } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { useEffect, useRef, useState, type FC, type ReactNode } from 'react';
import { shownAvatar, useLivePhoto } from '@/lib/session';
import { photoSrc } from '@/lib/photoSrc';
import type { SocialPost } from './types';

function initials(name: string) {
  const letters = name.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  return letters || '?';
}

function shareCopy(post: SocialPost) {
  const block = post.blocks?.find((item) => item.type === 'text');
  const fromBlock = block && block.type === 'text' ? block.text.trim() : '';
  const text = fromBlock || post.body.trim() || post.bannerTitle?.trim() || post.journalExcerpt?.trim() || '';
  const title = post.bannerTitle?.trim() || text.split('\n')[0]?.slice(0, 120) || `Post de ${post.author}`;
  const imageBlock = post.blocks?.find((item) => item.type === 'image' && item.display !== 'sticker');
  const image = photoSrc((imageBlock && imageBlock.type === 'image' ? imageBlock.url : '') || post.image || post.images?.[0] || '');
  return { title, text, image };
}

function Mark({ viewBox = '0 0 24 24', children }: { viewBox?: string; children: ReactNode }) {
  return <svg viewBox={viewBox} className="h-[26px] w-[26px]" aria-hidden="true">{children}</svg>;
}

function Stroke({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" className="h-[26px] w-[26px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

const Gmail = (
  <Mark viewBox="52 42 88 66">
    <path fill="#4285f4" d="M58 108h14V74L52 59v43c0 3.32 2.69 6 6 6" />
    <path fill="#34a853" d="M120 108h14c3.32 0 6-2.69 6-6V59l-20 15" />
    <path fill="#fbbc04" d="M120 48v26l20-15v-8c0-7.42-8.47-11.65-14.4-7.2" />
    <path fill="#ea4335" d="M72 74V48l24 18 24-18v26L96 92" />
    <path fill="#c5221f" d="M52 51v8l20 15V48l-5.6-4.2c-5.94-4.45-14.4-.22-14.4 7.2" />
  </Mark>
);

const Discord = (
  <Mark>
    <path fill="#5865F2" d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" />
  </Mark>
);

const WhatsApp = (
  <Mark>
    <path fill="#25D366" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
  </Mark>
);

const Teams = (
  <Mark>
    <circle cx="18.3" cy="6" r="2.3" fill="#7b83eb" />
    <path fill="#7b83eb" d="M16 9.4h5.2a1.3 1.3 0 011.3 1.3v3.8a3.4 3.4 0 01-3.4 3.4 3.4 3.4 0 01-3.4-3.4V9.4z" />
    <rect x="1.5" y="5.2" width="14" height="14" rx="2.4" fill="#5059c9" />
    <path fill="#fff" d="M4.6 9.3h7.8v1.7H9.3v6H7.7v-6H4.6z" />
  </Mark>
);

const Telegram = (
  <Mark>
    <path fill="#26A5E4" d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
  </Mark>
);

const LinkedIn = (
  <Mark>
    <path fill="#0A66C2" d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
  </Mark>
);

const Mail = (
  <Stroke>
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="m3 7 9 6 9-6" />
  </Stroke>
);

type Target = { title: string; url: string };

const channels = [
  { name: 'Gmail', color: '#d93025', icon: Gmail, href: (item: Target) => `https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent(item.title)}&body=${encodeURIComponent(`${item.title}\n${item.url}`)}` },
  { name: 'Discord', color: '#5865f2', icon: Discord, discord: true },
  { name: 'WhatsApp', color: '#25d366', icon: WhatsApp, href: (item: Target) => `https://wa.me/?text=${encodeURIComponent(`${item.title} ${item.url}`)}` },
] as const;

const moreChannels = [
  { name: 'E-mail', color: '#6644e0', icon: Mail, href: (item: Target) => `mailto:?subject=${encodeURIComponent(item.title)}&body=${encodeURIComponent(`${item.title}\n${item.url}`)}` },
  { name: 'Teams', color: '#5b5fc7', icon: Teams, href: (item: Target) => `https://teams.microsoft.com/share?href=${encodeURIComponent(item.url)}&msgText=${encodeURIComponent(item.title)}` },
  { name: 'Telegram', color: '#26a5e4', icon: Telegram, href: (item: Target) => `https://t.me/share/url?url=${encodeURIComponent(item.url)}&text=${encodeURIComponent(item.title)}` },
  { name: 'LinkedIn', color: '#0a66c2', icon: LinkedIn, href: (item: Target) => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(item.url)}` },
] as const;

function copyNow(url: string) {
  const field = document.createElement('textarea');
  field.value = url;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.left = '-9999px';
  document.body.appendChild(field);
  field.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  field.remove();
  return copied;
}

async function writeLink(url: string) {
  const legacy = copyNow(url);
  try {
    await Promise.race([
      navigator.clipboard.writeText(url),
      new Promise<void>((_, reject) => window.setTimeout(() => reject(new Error('timeout')), 700)),
    ]);
    return true;
  } catch {
    return legacy;
  }
}

const bubble = 'grid h-14 w-14 place-items-center rounded-full bg-white text-[var(--c)] shadow-[4px_4px_10px_#d8d2ee,-3px_-3px_8px_#fff,0_0_0_1px_#e8e4f4] transition duration-200 group-hover:-translate-y-[3px] group-hover:scale-[1.08] group-hover:shadow-[6px_8px_16px_#d8d2ee,-3px_-3px_8px_#fff,0_0_0_1.5px_var(--c)] max-[380px]:h-12 max-[380px]:w-12 motion-reduce:transition-none';
const chip = 'group flex flex-col items-center gap-2.5 rounded-[14px] px-1 py-1 text-[12.5px] font-semibold text-[#6b6682] hover:text-[#1f1b2e] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#7c5cf5] max-[380px]:text-[11.5px]';

export const SharePostDialog: FC<{
  post: SocialPost | null;
  onClose: () => void;
  onShared: (id: string) => void;
}> = ({ post, onClose, onShared }) => {
  useLivePhoto();
  const [more, setMore] = useState(false);
  const [copied, setCopied] = useState(false);
  const urlRef = useRef<HTMLInputElement>(null);
  const copyRef = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | null>(null);
  const recorded = useRef(false);
  const copy = post ? shareCopy(post) : null;
  const url = post ? `${window.location.origin}/publicacao/${post.id}` : '';

  useEffect(() => {
    setMore(false);
    setCopied(false);
    recorded.current = false;
  }, [post?.id]);

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  function mark() {
    if (!post || recorded.current) return;
    recorded.current = true;
    onShared(post.id);
  }

  async function copyLink(discord = false) {
    const ok = await writeLink(url);
    if (!ok) {
      toast.error('Não foi possível copiar o link.');
      return;
    }
    if (discord) {
      window.open('https://discord.com/app', '_blank', 'noopener');
      toast.success('Link copiado. Cole no Discord');
    } else {
      setCopied(true);
      toast.success('Link copiado');
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2200);
    }
    mark();
  }

  return (
    <Dialog open={Boolean(post)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        showCloseButton={false}
        overlayClassName="!bg-[rgba(31,27,46,0.4)] !backdrop-blur-none"
        aria-labelledby="compartilhar-titulo"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          copyRef.current?.focus();
        }}
        className="!flex !max-h-[calc(100vh-32px)] !w-[min(420px,calc(100%-2rem))] !max-w-[420px] !flex-col !gap-0 !overflow-y-auto !rounded-[26px] !border-0 !bg-white !p-7 !shadow-[0_30px_80px_-20px_rgba(79,51,184,0.45)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:!max-w-[420px] [@media(max-height:640px)]:!px-[22px] [@media(max-height:640px)]:!py-5"
      >
        {post && copy ? (
          <>
            <div className="mb-[26px] flex items-center justify-between [@media(max-height:640px)]:mb-4">
              <h2 id="compartilhar-titulo" className="text-[19px] font-bold tracking-tight text-[#1f1b2e]">Compartilhar</h2>
              <button type="button" aria-label="Fechar" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full text-[19px] leading-none text-[#8a85a0] hover:bg-[#f6f3ff] hover:text-[#6644e0]">×</button>
            </div>
            <div className="mb-[26px] flex items-center gap-3.5 rounded-[20px] bg-white p-4 shadow-[10px_10px_24px_#d8d2ee,-6px_-6px_18px_#fff,0_0_0_1px_#e8e4f4] [@media(max-height:640px)]:mb-4">
              {shownAvatar(post.authorId, post.author, post.avatar) ? (
                <img src={shownAvatar(post.authorId, post.author, post.avatar)} alt="" className="h-[42px] w-[42px] shrink-0 rounded-full object-cover" />
              ) : (
                <span className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-full bg-[#ece6ff] text-[13px] font-bold text-[#4f33b8]">{initials(post.author)}</span>
              )}
              <div className="min-w-0 flex-1">
                <b className="mb-[3px] block text-sm font-bold text-[#1f1b2e]">{post.author}</b>
                <p className="line-clamp-2 text-[13px] leading-snug break-words text-[#6b6682]">{copy.text || copy.title}</p>
              </div>
              {copy.image ? <img src={copy.image} alt="" className="h-14 w-14 shrink-0 rounded-[14px] bg-[#f6f5fa] object-cover" /> : null}
            </div>
            <div className="mb-7 px-[3px] [@media(max-height:640px)]:mb-[18px]">
              <div className="grid grid-cols-4 gap-2.5">
                {channels.map((item) => 'discord' in item ? (
                  <button key={item.name} type="button" className={chip} style={{ ['--c' as string]: item.color }} onClick={() => void copyLink(true)}>
                    <span className={bubble}>{item.icon}</span>
                    {item.name}
                  </button>
                ) : (
                  <a key={item.name} className={chip} style={{ ['--c' as string]: item.color }} href={item.href({ title: copy.title, url })} target="_blank" rel="noopener noreferrer" onClick={mark}>
                    <span className={bubble}>{item.icon}</span>
                    {item.name}
                  </a>
                ))}
                <button type="button" className={chip} style={{ ['--c' as string]: '#7c5cf5' }} aria-expanded={more} onClick={() => setMore((open) => !open)}>
                  <span className={bubble}>
                    <svg viewBox="0 0 24 24" className={`h-[26px] w-[26px] transition-transform duration-200 ${more ? 'rotate-45' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                  </span>
                  {more ? 'Menos' : 'Mais'}
                </button>
              </div>
              {more ? (
                <div className="mt-3.5 grid grid-cols-4 gap-2.5 border-t border-[#e8e4f4] pt-3.5">
                  {moreChannels.map((item) => (
                    <a key={item.name} className={chip} style={{ ['--c' as string]: item.color }} href={item.href({ title: copy.title, url })} target="_blank" rel="noopener noreferrer" onClick={mark}>
                      <span className={bubble}>{item.icon}</span>
                      {item.name}
                    </a>
                  ))}
                </div>
              ) : null}
            </div>
            <div className="flex items-center gap-2.5 rounded-[18px] bg-[#f6f5fa] py-[7px] pr-[7px] pl-4">
              <input ref={urlRef} readOnly value={url} aria-label="Link do post" onFocus={(event) => event.target.select()} className="min-w-0 flex-1 truncate border-0 bg-transparent text-[13px] text-[#6b6682] outline-none" />
              <button
                ref={copyRef}
                type="button"
                onClick={() => void copyLink(false)}
                className={`inline-flex items-center gap-[7px] rounded-xl px-[18px] py-[11px] text-[13px] font-semibold whitespace-nowrap text-white transition ${copied ? 'bg-[#17a58b] shadow-[0_8px_18px_-8px_rgba(23,165,139,0.8)]' : 'bg-[#6644e0] shadow-[0_8px_18px_-8px_rgba(102,68,224,0.8)] hover:bg-[#4f33b8]'}`}
              >
                <svg viewBox="0 0 24 24" className="h-[15px] w-[15px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {copied ? <path d="m5 12 5 5 9-10" /> : <><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h8" /></>}
                </svg>
                {copied ? 'Copiado' : 'Copiar'}
              </button>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
};
