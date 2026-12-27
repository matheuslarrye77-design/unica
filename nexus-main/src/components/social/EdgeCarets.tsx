import { useRef, type ClipboardEvent, type FC, type KeyboardEvent } from 'react';

type Rim = 'left' | 'right' | 'top' | 'bottom';

const hit: Record<Rim, string> = {
  left: 'inset-y-3 -left-1 w-4',
  right: 'inset-y-3 -right-1 w-4',
  top: 'inset-x-3 -top-0.5 h-3',
  bottom: 'inset-x-3 -bottom-0.5 h-3',
};

const bar: Record<Rim, string> = {
  left: 'left-0 top-1/2 h-[22px] w-[1.5px] -translate-y-1/2',
  right: 'right-0 top-1/2 h-[22px] w-[1.5px] -translate-y-1/2',
  top: 'left-0 top-0 h-[22px] w-[1.5px]',
  bottom: 'bottom-0 left-0 h-[22px] w-[1.5px]',
};

const label: Record<Rim, string> = {
  left: 'Cursor antes',
  right: 'Cursor depois',
  top: 'Cursor antes',
  bottom: 'Cursor depois',
};

export const EdgeCarets: FC<{
  onKey: (event: KeyboardEvent<HTMLTextAreaElement>, before: boolean) => void;
  onPaste?: (event: ClipboardEvent<HTMLTextAreaElement>, before: boolean) => void;
}> = ({ onKey, onPaste }) => {
  const nodes = useRef<Partial<Record<Rim, HTMLTextAreaElement | null>>>({});
  return (
    <span className="pointer-events-none absolute inset-0">
      {(['left', 'right', 'top', 'bottom'] as const).map((rim) => {
        const before = rim === 'left' || rim === 'top';
        return (
          <span key={rim}>
            <button
              type="button"
              tabIndex={-1}
              aria-label={label[rim]}
              onMouseDown={(event) => {
                event.preventDefault();
                nodes.current[rim]?.focus();
              }}
              className={`pointer-events-auto absolute z-10 cursor-text ${hit[rim]}`}
            />
            <textarea
              ref={(node) => { nodes.current[rim] = node; }}
              tabIndex={-1}
              aria-label={label[rim]}
              value=""
              rows={1}
              onFocus={(event) => { event.currentTarget.style.backgroundColor = '#1f1b2e'; }}
              onBlur={(event) => { event.currentTarget.style.backgroundColor = 'transparent'; }}
              onChange={() => undefined}
              onPaste={(event) => onPaste?.(event, before)}
              onKeyDown={(event) => onKey(event, before)}
              className={`pointer-events-none absolute z-[11] resize-none overflow-hidden border-0 bg-transparent p-0 text-transparent outline-none caret-transparent ${bar[rim]}`}
            />
          </span>
        );
      })}
    </span>
  );
};
