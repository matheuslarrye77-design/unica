import { BirthdayTicket } from '@/components/celebrations/BirthdayTicket';
import { useEffect, useRef, type FC } from 'react';
import { createPortal } from 'react-dom';
import './birthdayReveal.css';

type Props = {
  open: boolean;
  nome: string;
  personId: string;
  hoje?: boolean;
  anchor: () => DOMRect | null;
  onClose: () => void;
};

export const BirthdayReveal: FC<Props> = ({ open, nome, personId, hoje = false, anchor, onClose }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const veilRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const envRef = useRef<HTMLButtonElement>(null);
  const letterRef = useRef<HTMLSpanElement>(null);
  const paperRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const fiosRef = useRef<HTMLCanvasElement>(null);
  const confeteRef = useRef<HTMLCanvasElement>(null);
  const anchorRef = useRef(anchor);
  const closeCb = useRef(onClose);
  anchorRef.current = anchor;
  closeCb.current = onClose;

  useEffect(() => {
    if (!open) return;
    const root = rootRef.current;
    const veil = veilRef.current;
    const stage = stageRef.current;
    const env = envRef.current;
    const letter = letterRef.current;
    const paper = paperRef.current;
    const corpo = bodyRef.current;
    const xbtn = closeRef.current;
    const bg = fiosRef.current;
    const cv = confeteRef.current;
    if (!root || !veil || !stage || !env || !letter || !paper || !corpo || !xbtn || !bg || !cv) return;

    const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
    const g = bg.getContext('2d');
    const c = cv.getContext('2d', { alpha: true, desynchronized: true });
    if (!g || !c) return;

    let state: 'hidden' | 'idle' | 'opening' | 'open' | 'closing' = 'hidden';
    const timers: number[] = [];
    const anims: Animation[] = [];
    let parts: { x: number; y: number; vx: number; vy: number; w: number; h: number; r: number; vr: number; f: number; vf: number; s: number; c: string }[] = [];
    let looping = false;
    let lastFrame = 0;
    let W = 0;
    let H = 0;
    let pixel = 1;
    let rodando = false;
    let fundoSujo = true;
    let mx = -999;
    let my = -999;
    const R = 36;
    let cells: { x: number; y: number; g: number; d: number }[] = [];
    const CORES = ['#4a00f5', '#6d28ff', '#8b5cf6', '#c4b5fd', '#db2777', '#ec4899', '#f472b6', '#f9a8d4'];

    const later = (fn: () => void, t: number) => {
      timers.push(window.setTimeout(fn, reduce ? 10 : t));
    };
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);

    const peca = (x: number, y: number, vx: number, vy: number) => {
      parts.push({ x, y, vx, vy, w: rnd(6, 11), h: rnd(4, 7), r: rnd(0, 6.3), vr: rnd(-.14, .14), f: rnd(0, 6.3), vf: rnd(.06, .18), s: Math.random() * 3 | 0, c: CORES[Math.random() * CORES.length | 0] });
    };
    const quadro = (now: number) => {
      const dt = Math.min(2, Math.max(.4, (now - (lastFrame || now)) / 16.67));
      lastFrame = now;
      c.setTransform(pixel, 0, 0, pixel, 0, 0);
      c.clearRect(0, 0, W, H);
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.vx *= Math.pow(.982, dt);
        p.vy = p.vy < 3 ? p.vy + .18 * dt : p.vy * Math.pow(.96, dt);
        p.x += (p.vx + Math.sin(p.f) * .35) * dt;
        p.y += p.vy * dt;
        p.r += p.vr * dt;
        p.f += p.vf * dt;
        if (p.y > H + 20) {
          parts.splice(i, 1);
          continue;
        }
        const flip = Math.cos(p.f) || .05;
        const cos = Math.cos(p.r);
        const sin = Math.sin(p.r);
        c.setTransform(pixel * cos, pixel * sin, -pixel * sin * flip, pixel * cos * flip, pixel * p.x, pixel * p.y);
        c.fillStyle = p.c;
        if (p.s === 0) c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        else if (p.s === 1) {
          c.beginPath();
          c.arc(0, 0, p.h * .6, 0, 7);
          c.fill();
        } else c.fillRect(-p.w, -1.3, p.w * 2, 2.6);
      }
      c.setTransform(pixel, 0, 0, pixel, 0, 0);
      if (parts.length) requestAnimationFrame(quadro);
      else {
        looping = false;
        lastFrame = 0;
        if (state !== 'hidden') acordaFundo();
      }
    };
    const explode = (x: number, y: number, n: number, forca: number, ang: number, abertura: number) => {
      if (reduce) return;
      for (let i = 0; i < n; i++) {
        const a = ang + rnd(-abertura, abertura);
        const s = rnd(forca * .4, forca);
        peca(x, y, Math.cos(a) * s, Math.sin(a) * s);
      }
      if (!looping) {
        looping = true;
        lastFrame = 0;
        requestAnimationFrame(quadro);
      }
    };
    const chuva = (n: number) => {
      if (reduce) return;
      for (let i = 0; i < n; i++) peca(rnd(0, W), -rnd(10, H * .6), rnd(-.5, .5), rnd(1.1, 2.6));
      if (!looping) {
        looping = true;
        lastFrame = 0;
        requestAnimationFrame(quadro);
      }
    };

    const pts = (x: number, y: number, r: number) => {
      const p: [number, number][] = [];
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 3 * i - Math.PI / 2;
        p.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
      }
      return p;
    };
    const path = (p: [number, number][]) => {
      g.beginPath();
      p.forEach((v) => g.lineTo(v[0], v[1]));
      g.closePath();
    };
    const gray = (l: number) => {
      l = Math.max(0, Math.min(255, Math.round(l)));
      return `rgb(${l},${l},${l + 2})`;
    };
    const size = () => {
      const k = Math.min(devicePixelRatio || 1, 1.5);
      pixel = k;
      W = innerWidth;
      H = innerHeight;
      cv.width = W * k;
      cv.height = H * k;
      bg.width = W * k;
      bg.height = H * k;
      c.setTransform(k, 0, 0, k, 0, 0);
      g.setTransform(k, 0, 0, k, 0, 0);
      fundoSujo = true;
      cells = [];
      const w = R * Math.sqrt(3);
      for (let j = 0; j * R * 1.5 < H + R; j++) {
        for (let i = 0; i * w < W + w; i++) {
          const x = i * w + (j % 2) * w / 2;
          const y = j * R * 1.5;
          const n = Math.abs(Math.sin(i * 12.9 + j * 78.2) * 43758.5453) % 1;
          cells.push({ x, y, g: 0, d: .15 + n * .85 });
        }
      }
    };
    const desenhaFundo = () => {
      if (state === 'hidden' || looping) {
        rodando = false;
        return;
      }
      let vivos = 0;
      g.clearRect(0, 0, W, H);
      cells.forEach((h) => {
        const near = Math.max(0, 1 - Math.hypot(h.x - mx, h.y - my) / 230);
        h.g = Math.max(Math.min(1, near * 1.8), h.g * .95);
        if (h.g < .01) return;
        vivos += 1;
        const dx = Math.max(-1, Math.min(1, (h.x - mx) / 230));
        const dy = Math.max(-1, Math.min(1, (h.y - my) / 230));
        const top = pts(h.x, h.y, R - 2);
        const low = pts(h.x - dx * h.d * 8, h.y - dy * h.d * 8 + h.d * 4, (R - 2) * (.88 - h.d * .36));
        g.globalAlpha = h.g;
        for (let i = 0; i < 6; i++) {
          const k = (i + 1) % 6;
          const lit = Math.cos(Math.PI / 3 * i - Math.PI / 3 - Math.PI / 4);
          path([top[i], top[k], low[k], low[i]]);
          g.fillStyle = g.strokeStyle = gray(244 + lit * 11 - h.d * 10);
          g.lineWidth = .6;
          g.fill();
          g.stroke();
        }
        path(low);
        const f = g.createLinearGradient(low[5][0], low[5][1], low[2][0], low[2][1]);
        f.addColorStop(0, gray(253 - h.d * 28));
        f.addColorStop(1, gray(255 - h.d * 8));
        g.fillStyle = f;
        g.fill();
        path(top);
        g.lineWidth = 2;
        g.strokeStyle = '#fff';
        g.stroke();
        path(pts(h.x, h.y, R));
        g.lineWidth = 1;
        g.strokeStyle = '#e9e9ee';
        g.stroke();
        const glow = Math.max(0, 1 - Math.hypot(h.x - mx, h.y - my) / 220);
        if (glow > 0) {
          path(top);
          g.fillStyle = `rgba(139,92,246,${glow * glow * .07})`;
          g.fill();
        }
        g.globalAlpha = 1;
      });
      fundoSujo = vivos > 0;
      if (fundoSujo) requestAnimationFrame(desenhaFundo);
      else rodando = false;
    };
    const acordaFundo = () => {
      fundoSujo = true;
      if (!rodando && !looping && state !== 'hidden') {
        rodando = true;
        requestAnimationFrame(desenhaFundo);
      }
    };

    const finalRect = () => {
      const width = Math.min(920, innerWidth - 48);
      const height = Math.min(width * 577 / 967, innerHeight - 96);
      const fitted = Math.min(width, height * 967 / 577);
      const fittedH = fitted * 577 / 967;
      return { left: (innerWidth - fitted) / 2, top: (innerHeight - fittedH) / 2, width: fitted, height: fittedH };
    };
    const setRect = (r: { left: number; top: number; width: number; height: number }) => {
      paper.style.left = `${r.left}px`;
      paper.style.top = `${r.top}px`;
      paper.style.width = `${r.width}px`;
      paper.style.height = `${r.height}px`;
    };
    const openCard = () => {
      if (state !== 'idle') return;
      state = 'opening';
      env.disabled = true;
      root.classList.add('is-open');
      later(() => root.classList.add('is-out'), 450);
      later(() => {
        const r = letter.getBoundingClientRect();
        const f = finalRect();
        corpo.style.width = '100%';
        corpo.scrollTop = 0;
        setRect(r);
        paper.style.borderRadius = '12px';
        paper.classList.add('on');
        letter.style.visibility = 'hidden';
        void paper.offsetWidth;
        setRect(f);
        paper.style.borderRadius = '32px';
        root.classList.add('is-expand');
        explode(-10, H * .9, 42, 22, -1.1, .35);
        explode(W + 10, H * .9, 42, 22, -2.04, .35);
      }, 1200);
      later(() => {
        paper.classList.add('ready');
        state = 'open';
        corpo.focus({ preventScroll: true });
      }, 2000);
    };
    const px = (r: { left: number; top: number; width: number; height: number }, raio: string, cor: string) => ({
      left: `${r.left}px`,
      top: `${r.top}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
      borderRadius: raio,
      backgroundColor: cor,
    });
    const reset = () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers.length = 0;
      anims.forEach((anim) => anim.cancel());
      anims.length = 0;
      root.classList.remove('show', 'is-open', 'is-out', 'is-expand');
      paper.classList.remove('on', 'ready');
      paper.style.cssText = '';
      stage.style.opacity = '';
      letter.style.visibility = '';
      env.disabled = false;
      state = 'hidden';
    };
    const closeCard = () => {
      if (state !== 'open' && state !== 'idle') return;
      const tinhaCartao = state === 'open';
      state = 'closing';
      const alvo = anchorRef.current() ?? new DOMRect(innerWidth - 76, innerHeight - 140, 56, 56);
      const bx = alvo.left + alvo.width / 2;
      const by = alvo.top + alvo.height / 2;
      const dur = reduce ? 10 : 900;
      stage.style.opacity = '0';
      if (tinhaCartao) {
        const f = finalRect();
        const meio = { left: innerWidth / 2 - 42, top: innerHeight / 2 - 42, width: 84, height: 84 };
        paper.classList.remove('ready');
        paper.style.transition = 'none';
        anims.push(paper.animate([
          { offset: 0, easing: 'cubic-bezier(.7,0,.2,1)', ...px(f, '32px', '#fff') },
          { offset: .48, easing: 'cubic-bezier(.6,-.3,.4,1)', ...px(meio, '42px', '#4a00f5') },
          { offset: 1, ...px({ left: alvo.left, top: alvo.top, width: alvo.width, height: alvo.height }, '26px', '#4a00f5') },
        ], { duration: dur, fill: 'forwards' }));
      }
      anims.push(veil.animate([
        { clipPath: `circle(150% at ${bx}px ${by}px)` },
        { clipPath: `circle(0px at ${bx}px ${by}px)` },
      ], { duration: dur * .75, delay: dur * .25, easing: 'cubic-bezier(.7,0,.2,1)', fill: 'both' }));
      later(() => {
        reset();
        explode(bx, by - 20, 22, 11, -1.75, .9);
        closeCb.current();
      }, dur + 30);
    };

    const onMove = (event: PointerEvent) => {
      mx = event.clientX;
      my = event.clientY;
      acordaFundo();
    };
    const onLeave = () => {
      mx = my = -999;
      acordaFundo();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const bilhete = document.querySelector('[aria-label="Fechar bilhete"]');
      if (bilhete instanceof HTMLElement) {
        bilhete.click();
        return;
      }
      closeCard();
    };
    const onResize = () => {
      size();
      if (state === 'open') {
        const f = finalRect();
        corpo.style.width = '100%';
        setRect(f);
      }
    };

    size();
    state = 'idle';
    root.classList.add('show');
    chuva(48);
    acordaFundo();
    later(() => root.focus({ preventScroll: true }), 1200);

    env.addEventListener('click', openCard);
    xbtn.addEventListener('click', closeCard);
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener('pointerdown', onMove, { passive: true });
    addEventListener('keydown', onKey);
    addEventListener('resize', onResize);
    document.documentElement.addEventListener('mouseleave', onLeave);

    return () => {
      env.removeEventListener('click', openCard);
      xbtn.removeEventListener('click', closeCard);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerdown', onMove);
      removeEventListener('keydown', onKey);
      removeEventListener('resize', onResize);
      document.documentElement.removeEventListener('mouseleave', onLeave);
      reset();
      parts = [];
    };
  }, [open, nome, hoje]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div className="bday-reveal">
      <div className="bday show" ref={rootRef} role="dialog" aria-modal="true" aria-label="Recado de aniversário" tabIndex={-1}>
        <div className="veil" ref={veilRef}><canvas id="bday-fios" ref={fiosRef} aria-hidden="true" /></div>
        <div className="stage" ref={stageRef}>
          <div className="greet">
            <span className="pill">{hoje ? 'Hoje é o seu dia' : 'Ontem foi o seu dia'}</span>
            <h1>{nome ? <>Feliz aniversário, <b>{nome}!</b></> : 'Feliz aniversário!'}</h1>
            <p>A turma preparou um recado para você. Abra o envelope para ler.</p>
          </div>
          <div className="drop"><div className="bob">
            <button className="env" ref={envRef} type="button" aria-label="Abrir o recado da turma">
              <span className="back" />
              <span className="letter" ref={letterRef} />
              <span className="pocket"><svg viewBox="0 0 100 66" preserveAspectRatio="none" aria-hidden="true">
                <polygon points="0,0 50,37 0,66" fill="#e9e2ff" /><polygon points="100,0 50,37 100,66" fill="#e2d9ff" />
                <polygon points="0,66 50,34 100,66" fill="#f5f2ff" />
              </svg></span>
              <span className="flap"><i className="f-out" /><i className="f-in" /></span>
              <span className="seal"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-8-4.9-8-11a4.5 4.5 0 018-2.8A4.5 4.5 0 0120 10c0 6.1-8 11-8 11z" /></svg></span>
            </button>
          </div></div>
          <p className="hint">Toque no envelope para abrir</p>
        </div>
        <section className="paper" ref={paperRef} aria-label="Recado da turma">
          <div className="paper-body" ref={bodyRef} tabIndex={-1}>
            <BirthdayTicket embedded personId={personId} />
          </div>
          <button className="x" ref={closeRef} type="button" aria-label="Fechar recado"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        </section>
      </div>
      <canvas id="bday-confete" ref={confeteRef} aria-hidden="true" />
    </div>,
    document.body,
  );
};
