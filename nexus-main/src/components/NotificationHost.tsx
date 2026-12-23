import { NoticeHoneycomb } from '@/components/NoticeHoneycomb';
import { loadNotifications, noticeWhen, readNotifications, type NoticeItem } from '@/lib/notifications';
import { AtSign, Image, Lightbulb, MessageSquare, Smile, Video, X } from 'lucide-react';
import { useEffect, useRef, useState, type FC } from 'react';
import { useNavigate } from 'react-router-dom';

const COLORS: Record<NoticeItem['kind'], string> = {
  com: '#4f00ff',
  men: '#0e8fb8',
  sug: '#0f9d6e',
  rea: '#d6336c',
};

function KindIcon({ kind }: { kind: NoticeItem['kind'] }) {
  if (kind === 'men') return <AtSign className="h-3 w-3" />;
  if (kind === 'sug') return <Lightbulb className="h-3 w-3" />;
  if (kind === 'rea') return <Smile className="h-3 w-3" />;
  return <MessageSquare className="h-3 w-3" />;
}

function initials(name: string) {
  return name.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

async function ensureWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('/sw-notifications.js');
  } catch {
    /* o aviso do navegador ainda pode sair sem o worker */
  }
}

export async function askComputerNotices() {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  try {
    return (await Notification.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

function playSound() {
  const audio = new Audio('/notification.mp3');
  audio.volume = 0.9;
  void audio.play().catch(() => undefined);
}

function outsidePlatform() {
  return document.hidden;
}

async function showComputerNotice(item: NoticeItem) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const title = `${item.actorName} ${item.action}`;
  const options = { body: item.preview, icon: '/favicon.png', data: { href: item.href } };
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) {
      await registration.showNotification(title, options);
      return;
    }
  } catch {
    /* cai no aviso simples do navegador */
  }
  try {
    const notice = new Notification(title, options);
    notice.onclick = () => {
      window.focus();
      window.location.assign(item.href || '/');
    };
  } catch {
    /* o navegador bloqueou o aviso */
  }
}

export const NotificationHost: FC = () => {
  const navigate = useNavigate();
  const [stack, setStack] = useState<NoticeItem[]>([]);
  const known = useRef<Set<string> | null>(null);
  const soundLock = useRef(0);

  useEffect(() => {
    void ensureWorker();
    const unlock = () => {
      void askComputerNotices();
      window.removeEventListener('pointerdown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  useEffect(() => {
    let alive = true;
    const pull = async () => {
      try {
        const data = await loadNotifications();
        if (!alive) return;
        window.dispatchEvent(new CustomEvent('unica-notifications', { detail: data }));
        if (!known.current) {
          known.current = new Set(data.items.map((item) => item.id));
          return;
        }
        const fresh = data.items.filter((item) => !item.read && !known.current?.has(item.id));
        fresh.forEach((item) => known.current?.add(item.id));
        if (!fresh.length) return;
        if (Date.now() - soundLock.current > 400) {
          soundLock.current = Date.now();
          playSound();
        }
        if (outsidePlatform()) {
          fresh.slice(0, 3).forEach((item) => { void showComputerNotice(item); });
        } else {
          setStack((current) => [...current, ...fresh].slice(-2));
        }
      } catch {
        /* a próxima consulta tenta de novo */
      }
    };
    void pull();
    const timer = window.setInterval(() => { void pull(); }, 1200);
    const onVisible = () => { void pull(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);

  useEffect(() => {
    if (!stack.length) return;
    const timers = stack.map((item) => window.setTimeout(() => {
      setStack((current) => current.filter((entry) => entry.id !== item.id));
    }, 8000));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [stack]);

  if (!stack.length) return null;

  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-[90] flex w-[min(410px,calc(100%-32px))] flex-col gap-3">
      {stack.map((item) => (
        <article key={item.id} className="pointer-events-auto relative overflow-hidden rounded-[24px] border border-[#e6e2fb] bg-white px-[18px] pt-3.5 pb-[18px] shadow-[0_20px_50px_rgba(5,2,30,0.5)] animate-[notice-in_.45s_cubic-bezier(.3,1.25,.5,1)]">
          <NoticeHoneycomb />
          <div className="relative z-[2]">
            <div className="relative mb-3 flex items-center justify-center gap-1.5 text-[12px] text-[#6b7090]">
              <b className="text-[13px] font-medium text-[#161b33]">Única Conecta</b>
              <span>· {noticeWhen(item.createdAt)}</span>
              <button type="button" aria-label="Fechar" className="absolute top-1/2 right-0 grid -translate-y-1/2 place-items-center text-[#6b7090]" onClick={() => setStack((current) => current.filter((entry) => entry.id !== item.id))}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex items-center gap-3.5">
              <div className="relative grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-full bg-[#ede9fe] text-[13px] font-semibold text-[#4f00ff]">
                {item.actorAvatar ? <img src={item.actorAvatar} alt="" className="h-full w-full object-cover" /> : initials(item.actorName)}
                <i className="absolute -right-1 -bottom-1 grid h-[23px] w-[23px] place-items-center rounded-full border-2 border-white text-white" style={{ background: COLORS[item.kind] }}>
                  <KindIcon kind={item.kind} />
                </i>
              </div>
              <div className="min-w-0 leading-[1.4]">
                <p className="text-[15px] text-[#161b33]"><b>{item.actorName}</b> {item.action}</p>
                <p className="mt-1 flex items-center gap-1.5 text-[13px] text-[#6b7090]">
                  {item.media === 'foto' ? <Image className="h-4 w-4" /> : null}
                  {item.media === 'video' ? <Video className="h-4 w-4" /> : null}
                  <span className="truncate">{item.preview}</span>
                </p>
              </div>
            </div>
            <div className="mt-3.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                className="rounded-full bg-[#4f00ff] px-3 py-2 text-[13px] font-medium text-white transition hover:-translate-y-0.5 active:scale-[0.98]"
                onClick={() => {
                  setStack((current) => current.filter((entry) => entry.id !== item.id));
                  void readNotifications([item.id]).then((data) => window.dispatchEvent(new CustomEvent('unica-notifications', { detail: data })));
                  navigate(item.href || '/');
                }}
              >
                Visualizar
              </button>
              <button
                type="button"
                className="rounded-full border border-[#e6e2fb] px-3 py-2 text-[13px] text-[#6b7090] transition hover:-translate-y-0.5 active:scale-[0.98]"
                onClick={() => {
                  setStack((current) => current.filter((entry) => entry.id !== item.id));
                  void readNotifications([item.id]).then((data) => window.dispatchEvent(new CustomEvent('unica-notifications', { detail: data })));
                }}
              >
                Marcar como lida
              </button>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
};
