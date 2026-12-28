import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { loadNotifications, noticeWhen, readNotifications, type NoticeItem, type NoticePayload } from '@/lib/notifications';
import { shownAvatar, useLivePhoto } from '@/lib/session';
import { useTeamDirectory } from '@/lib/useTeamDirectory';
import { Bell } from 'lucide-react';
import { type FC, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

export const NotificationDropdown: FC<{ compact?: boolean }> = ({ compact = false }) => {
  const navigate = useNavigate();
  useLivePhoto();
  useTeamDirectory();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NoticeItem[]>([]);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    const apply = (data: NoticePayload) => {
      setItems(data.items);
      setUnread(data.unread);
    };
    const onNotice = (event: Event) => {
      const detail = (event as CustomEvent<NoticePayload>).detail;
      if (detail) apply(detail);
    };
    const openMenu = () => setOpen(true);
    window.addEventListener('unica-notifications', onNotice);
    window.addEventListener('unica-open-notifications', openMenu);
    void loadNotifications().then(apply).catch(() => undefined);
    return () => {
      window.removeEventListener('unica-notifications', onNotice);
      window.removeEventListener('unica-open-notifications', openMenu);
    };
  }, []);

  async function openItem(item: NoticeItem) {
    setOpen(false);
    if (!item.read) {
      const data = await readNotifications([item.id]).catch(() => null);
      if (data) {
        setItems(data.items);
        setUnread(data.unread);
        window.dispatchEvent(new CustomEvent('unica-notifications', { detail: data }));
      }
    }
    navigate(item.href || '/');
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className={compact ? 'relative h-8 w-8 rounded-full text-[#6B33F6] hover:bg-white hover:text-[#6B33F6]' : 'relative h-9 w-9 rounded-[10px] text-muted-foreground hover:text-foreground'} aria-label="Notificações">
          <Bell className={compact ? 'h-4 w-4' : 'h-[1.2rem] w-[1.2rem]'} />
          {unread > 0 && (
            <Badge
              variant="destructive"
              className={compact ? 'absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center p-0 text-[10px]' : 'absolute -top-1 -right-1 h-5 w-5 flex items-center justify-center p-0 text-xs'}
            >
              {unread > 9 ? '9+' : unread}
            </Badge>
          )}
          <span className="sr-only">Ver notificações</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-96 p-0 shadow-lg border">
        <div className="p-4 border-b bg-muted/30">
          <div className="flex items-center justify-between">
            <h4 className="font-semibold text-base">Notificações</h4>
            {unread > 0 ? (
              <Button variant="ghost" size="sm" className="h-7 px-3 text-xs hover:bg-background" onClick={() => {
                void readNotifications(undefined, true).then((data) => {
                  setItems(data.items);
                  setUnread(data.unread);
                  window.dispatchEvent(new CustomEvent('unica-notifications', { detail: data }));
                });
              }}>
                Marcar todas como lidas
              </Button>
            ) : null}
          </div>
        </div>

        <div className="max-h-80 overflow-y-auto">
          {items.length === 0 ? (
            <div className="text-center text-muted-foreground py-12">
              <Bell className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p className="text-sm font-medium">Nenhuma notificação</p>
              <p className="text-xs mt-1 opacity-75">Você está em dia.</p>
            </div>
          ) : (
            <div className="py-2">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => { void openItem(item); }}
                  className={`flex w-full gap-3 p-4 text-left hover:bg-muted/40 transition-colors ${item.read ? '' : 'bg-primary/5'}`}
                >
                  <div className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full bg-[#ede9fe] text-[11px] font-semibold text-[#4f00ff]">
                    {shownAvatar(item.actorId, item.actorName, item.actorAvatar) ? <img src={shownAvatar(item.actorId, item.actorName, item.actorAvatar)} alt="" className="h-full w-full object-cover" /> : item.actorName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-3">
                      <h5 className={`text-sm leading-5 ${item.read ? 'font-medium text-foreground/90' : 'font-semibold text-foreground'}`}>
                        {item.actorName} {item.action}
                      </h5>
                      <span className="text-xs text-muted-foreground whitespace-nowrap mt-0.5">
                        {noticeWhen(item.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {item.preview}
                    </p>
                  </div>
                  {!item.read ? <div className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary" /> : null}
                </button>
              ))}
            </div>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
