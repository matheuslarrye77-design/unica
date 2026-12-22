import { useEffect, useRef, type FC } from 'react';
import { createPortal } from 'react-dom';
import './birthdayHint.css';

type Props = {
  target: HTMLElement | null;
  onOpen: () => void;
  onClose: () => void;
};

export const BirthdayHint: FC<Props> = ({ target, onOpen, onClose }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const spotRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const nubRef = useRef<HTMLSpanElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);
  const xRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef(onOpen);
  const closeRef = useRef(onClose);
  openRef.current = onOpen;
  closeRef.current = onClose;

  useEffect(() => {
    if (!target) return;
    const root = rootRef.current;
    const spot = spotRef.current;
    const card = cardRef.current;
    const nub = nubRef.current;
    const go = goRef.current;
    const xb = xRef.current;
    const catcher = root?.querySelector('.bh-catch');
    if (!root || !spot || !card || !nub || !go || !xb || !(catcher instanceof HTMLElement)) return;

    const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
    const timers: number[] = [];
    let done = false;
    const wait = (fn: () => void, t: number) => {
      timers.push(window.setTimeout(fn, reduce ? 10 : t));
    };
    const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

    const geom = () => {
      const r = target.getBoundingClientRect();
      const pad = 10;
      const w = r.width + pad * 2;
      const h = r.height + pad * 2;
      const cs = getComputedStyle(target).borderTopLeftRadius;
      const rad = cs.includes('%') ? Math.min(w, h) / 2 : (parseFloat(cs) || 0) + pad;
      return { left: r.left - pad, top: r.top - pad, w, h, rad: Math.min(rad, Math.min(w, h) / 2), cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    };
    const setSpot = (g: { left: number; top: number; w: number; h: number; rad: number }) => {
      spot.style.left = `${g.left}px`;
      spot.style.top = `${g.top}px`;
      spot.style.width = `${g.w}px`;
      spot.style.height = `${g.h}px`;
      spot.style.borderRadius = `${g.rad}px`;
    };
    const big = (g: { cx: number; cy: number }) => {
      const D = Math.hypot(innerWidth, innerHeight) * 2.4;
      return { left: g.cx - D / 2, top: g.cy - D / 2, w: D, h: D, rad: D / 2 };
    };
    const place = (g: { left: number; top: number; w: number; h: number; cx: number; cy: number }) => {
      const vw = innerWidth;
      const vh = innerHeight;
      const cw = Math.min(330, vw - 24);
      const gap = 22;
      card.style.setProperty('--cw', `${cw}px`);
      const ch = card.offsetHeight;
      const fits = {
        top: g.top - gap - ch >= 12,
        left: g.left - gap - cw >= 12,
        bottom: g.top + g.h + gap + ch <= vh - 12,
        right: g.left + g.w + gap + cw <= vw - 12,
      };
      const side = fits.top ? 'top' : fits.left ? 'left' : fits.bottom ? 'bottom' : fits.right ? 'right' : 'top';
      let x = 12;
      let y = 12;
      if (side === 'top' || side === 'bottom') {
        x = clamp(g.cx - cw / 2, 12, vw - cw - 12);
        y = side === 'top' ? g.top - gap - ch : g.top + g.h + gap;
        const nx = clamp(g.cx - x, 28, cw - 28);
        nub.style.cssText = `left:${nx - 9}px;${side === 'top' ? 'bottom:-8px' : 'top:-8px'}`;
      } else {
        y = clamp(g.cy - ch / 2, 12, vh - ch - 12);
        x = side === 'left' ? g.left - gap - cw : g.left + g.w + gap;
        const ny = clamp(g.cy - y, 28, ch - 28);
        nub.style.cssText = `top:${ny - 9}px;${side === 'left' ? 'right:-8px' : 'left:-8px'}`;
      }
      card.style.left = `${x}px`;
      card.style.top = `${y}px`;
      card.style.transformOrigin = `${clamp(g.cx - x, 0, cw)}px ${clamp(g.cy - y, 0, ch)}px`;
    };

    const ease = (t: number) => {
      const cx = 3 * 0.76;
      const bx = 3 * (0.24 - 0.76) - cx;
      const ax = 1 - cx - bx;
      const cy = 0;
      const by = 3 * (1 - 0) - cy;
      const ay = 1 - cy - by;
      const sampleX = (u: number) => ((ax * u + bx) * u + cx) * u;
      const sampleY = (u: number) => ((ay * u + by) * u + cy) * u;
      const sampleDX = (u: number) => (3 * ax * u + 2 * bx) * u + cx;
      let u = t;
      for (let i = 0; i < 5; i++) {
        const x = sampleX(u) - t;
        const d = sampleDX(u);
        if (Math.abs(x) < 1e-4 || Math.abs(d) < 1e-4) break;
        u -= x / d;
      }
      return sampleY(clamp(u, 0, 1));
    };
    const mix = (a: number, b: number, t: number) => a + (b - a) * t;
    const introMs = reduce ? 10 : 950;
    const started = performance.now();
    let frame = 0;
    spot.style.transition = 'none';
    const follow = () => {
      if (done) return;
      const live = geom();
      const t = Math.min(1, (performance.now() - started) / introMs);
      if (t < 1) {
        const from = big(live);
        const e = ease(t);
        setSpot({
          left: mix(from.left, live.left, e),
          top: mix(from.top, live.top, e),
          w: mix(from.w, live.w, e),
          h: mix(from.h, live.h, e),
          rad: mix(from.rad, live.rad, e),
        });
      } else {
        setSpot(live);
      }
      place(live);
      frame = requestAnimationFrame(follow);
    };
    const relayout = () => {
      if (done) return;
      const live = geom();
      spot.style.transition = 'none';
      if (performance.now() - started >= introMs) setSpot(live);
      place(live);
    };
    follow();
    wait(() => {
      root.classList.add('bh-ready');
      go.focus({ preventScroll: true });
    }, 900);
    const hide = (why: 'open' | 'later' | 'dismiss') => {
      if (done) return;
      done = true;
      cancelAnimationFrame(frame);
      removeEventListener('resize', relayout);
      removeEventListener('scroll', relayout, true);
      visualViewport?.removeEventListener('resize', relayout);
      visualViewport?.removeEventListener('scroll', relayout);
      layoutWatch.disconnect();
      removeEventListener('keydown', onKey);
      root.classList.add('bh-leaving');
      spot.style.transition = '';
      setSpot(big(geom()));
      timers.push(window.setTimeout(() => {
        if (why === 'open') openRef.current();
        else closeRef.current();
      }, reduce ? 20 : 620));
    };
    const openIt = () => hide('open');
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide('dismiss');
    };
    const inside = (event: MouseEvent) => {
      const r = target.getBoundingClientRect();
      return event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom;
    };
    const onCatch = (event: MouseEvent) => {
      if (inside(event)) openIt();
      else hide('dismiss');
    };
    const onMove = (event: MouseEvent) => {
      catcher.style.cursor = inside(event) ? 'pointer' : 'default';
    };

    addEventListener('resize', relayout);
    addEventListener('scroll', relayout, { passive: true, capture: true });
    visualViewport?.addEventListener('resize', relayout);
    visualViewport?.addEventListener('scroll', relayout);
    const layoutWatch = new ResizeObserver(relayout);
    layoutWatch.observe(document.documentElement);
    addEventListener('keydown', onKey);
    catcher.addEventListener('click', onCatch);
    catcher.addEventListener('mousemove', onMove);
    go.addEventListener('click', openIt);
    const dismiss = () => hide('later');
    xb.addEventListener('click', dismiss);

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      cancelAnimationFrame(frame);
      removeEventListener('resize', relayout);
      removeEventListener('scroll', relayout, true);
      visualViewport?.removeEventListener('resize', relayout);
      visualViewport?.removeEventListener('scroll', relayout);
      layoutWatch.disconnect();
      removeEventListener('keydown', onKey);
      catcher.removeEventListener('click', onCatch);
      catcher.removeEventListener('mousemove', onMove);
      go.removeEventListener('click', openIt);
      xb.removeEventListener('click', dismiss);
    };
  }, [target]);

  if (!target || typeof document === 'undefined') return null;

  return createPortal(
    <div className="bh-root" ref={rootRef} role="dialog" aria-label="Dica: recado de aniversário">
      <div className="bh-catch" />
      <div className="bh-spot" ref={spotRef} />
      <div className="bh-card" ref={cardRef}>
        <div className="bh-top" style={{ ['--i' as string]: 0 }}><span className="bh-pill">Surpresa de aniversário</span></div>
        <h3 style={{ ['--i' as string]: 1 }}>Sua equipe preparou um recado para você</h3>
        <p style={{ ['--i' as string]: 2 }}>Cada pessoa deixou uma mensagem. Toque no botão destacado para abrir e ler com calma.</p>
        <div className="bh-act" style={{ ['--i' as string]: 3 }}>
          <button className="bh-go" ref={goRef} type="button">Abrir agora</button>
        </div>
        <button className="bh-x" ref={xRef} type="button" aria-label="Fechar dica">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
        <span className="bh-nub" ref={nubRef} />
      </div>
    </div>,
    document.body,
  );
};
