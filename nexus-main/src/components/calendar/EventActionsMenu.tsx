import { MoreHorizontal } from 'lucide-react';
import { useEffect, useRef, useState, type FC } from 'react';
import { createPortal } from 'react-dom';

export const EventActionsMenu: FC<{
  title: string;
  onEdit: () => void;
  onDelete: () => void;
}> = ({ title, onEdit, onDelete }) => {
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const hide = () => setOpen(false);
    document.addEventListener('mousedown', close);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      document.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [open]);

  function toggle() {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 168;
    const left = Math.min(Math.max(12, rect.right - width), window.innerWidth - width - 12);
    const top = Math.min(rect.bottom + 6, window.innerHeight - 120);
    setBox({ top, left });
    setOpen((current) => !current);
  }

  return (
    <div className="cal-event-menu relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-label={`Mais ações de ${title}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          toggle();
        }}
        className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open && box ? createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label={`Ações de ${title}`}
          className="cal-event-menu fixed z-[90] min-w-[168px] overflow-auto rounded-[22px] bg-white p-2 shadow-[0_14px_40px_rgba(70,0,243,0.19)]"
          style={{ top: box.top, left: box.left }}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            onClick={(event) => {
              event.stopPropagation();
              setOpen(false);
              onEdit();
            }}
            className="flex w-full items-center rounded-2xl px-3 py-2.5 text-left text-[15px] text-[#241B33] hover:bg-[#F8F6FF] hover:shadow-[0_6px_20px_rgba(70,0,243,0.15)]"
          >
            Editar
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={(event) => {
              event.stopPropagation();
              setOpen(false);
              onDelete();
            }}
            className="flex w-full items-center rounded-2xl px-3 py-2.5 text-left text-[15px] text-[#241B33] hover:bg-[#F8F6FF] hover:shadow-[0_6px_20px_rgba(70,0,243,0.15)]"
          >
            Excluir
          </button>
        </div>,
        document.body,
      ) : null}
    </div>
  );
};
