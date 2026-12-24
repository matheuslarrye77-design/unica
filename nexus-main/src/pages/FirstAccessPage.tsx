import { loadInstitution, markFirstAccessDone } from '@/lib/institution';
import { rememberFirstAccess } from '@/lib/firstAccessMemory';
import { rememberPasswordToken } from '@/lib/passwordMemory';
import { actor } from '@/lib/session';
import { useEffect, useRef, useState, type FC } from 'react';
import './firstAccess.css';

const EYE = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);
const EYE_OFF = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 3l18 18M10.6 6.1A10 10 0 0112 5c6.4 0 10 7 10 7a17 17 0 01-3.2 4.1M6.5 6.8C3.7 8.6 2 12 2 12s3.6 7 10 7c1.6 0 3-.4 4.3-1M9.9 9.9a3 3 0 004.2 4.2" />
  </svg>
);

const H = 44;
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function daysIn(m: number, y: number) {
  return new Date(y, m, 0).getDate();
}

function BeeMark() {
  return (
    <svg viewBox="-50 -50 100 100">
      <defs>
        <radialGradient id="fa-ab" cx=".4" cy=".35" r=".75"><stop stopColor="#a78bfa" /><stop offset=".6" stopColor="#5a14ff" /><stop offset="1" stopColor="#22005f" /></radialGradient>
        <radialGradient id="fa-th" cx=".4" cy=".35" r=".7"><stop stopColor="#8b6cf0" /><stop offset="1" stopColor="#1e0b4d" /></radialGradient>
        <linearGradient id="fa-wg"><stop stopColor="#cfc6e8" stopOpacity=".75" /><stop offset="1" stopColor="#fff" stopOpacity=".25" /></linearGradient>
        <clipPath id="fa-ac"><path d="M0 2C11 2 14 13 12 22C10 32 4 39 0 42C-4 39-10 32-12 22C-14 13-11 2 0 2Z" /></clipPath>
      </defs>
      <g fill="none" stroke="#241046" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M-6-12L-15-18L-18-27L-21-30M-8-5L-20-3L-25 6L-29 8M-6 1L-15 12L-16 27L-20 33" />
        <path d="M-6-12L-15-18L-18-27L-21-30M-8-5L-20-3L-25 6L-29 8M-6 1L-15 12L-16 27L-20 33" transform="scale(-1 1)" />
        <path d="M-3-24L-8-33L-17-39M3-24L8-33L17-39" strokeWidth="1.1" />
      </g>
      <path d="M0 2C11 2 14 13 12 22C10 32 4 39 0 42C-4 39-10 32-12 22C-14 13-11 2 0 2Z" fill="url(#fa-ab)" />
      <g clipPath="url(#fa-ac)" fill="none" stroke="#170638">
        <path d="M-16 13Q0 18 16 13" strokeWidth="4.5" />
        <path d="M-16 23Q0 29 16 23" strokeWidth="5.5" />
        <path d="M-16 33Q0 39 16 33" strokeWidth="6" />
        <path d="M-16 16.5Q0 21.5 16 16.5M-16 27Q0 33 16 27" stroke="#ddd6fe" strokeWidth=".8" strokeDasharray=".5 1" />
      </g>
      <ellipse cy="-6" rx="9" ry="10" fill="url(#fa-th)" />
      <g className="fa-fuzz" stroke="#c4b5fd" strokeWidth=".45" opacity=".8" />
      <ellipse cy="-19" rx="7" ry="6" fill="#25105a" />
      <g fill="#0d0a08">
        <ellipse cx="-5.6" cy="-19.5" rx="2.8" ry="4.8" transform="rotate(22 -5.6 -19.5)" />
        <ellipse cx="5.6" cy="-19.5" rx="2.8" ry="4.8" transform="rotate(-22 5.6 -19.5)" />
      </g>
      <g transform="translate(5 -8)"><g className="w"><path d="M0 0C10-9 33-14 41-7C45-1 34 5 22 5C12 6 4 4 0 0Z" fill="url(#fa-wg)" stroke="#8d86a8" strokeWidth=".5" /><path d="M0 0Q20-7 39-6M3 0Q18-1 32 2M12-3Q22-9 32-10M17-1l9 5M24-5l8 4" fill="none" stroke="#6f6688" strokeWidth=".35" opacity=".7" /></g></g>
      <g transform="translate(-5 -8) scale(-1 1)"><g className="w"><path d="M0 0C10-9 33-14 41-7C45-1 34 5 22 5C12 6 4 4 0 0Z" fill="url(#fa-wg)" stroke="#8d86a8" strokeWidth=".5" /><path d="M0 0Q20-7 39-6M3 0Q18-1 32 2M12-3Q22-9 32-10M17-1l9 5M24-5l8 4" fill="none" stroke="#6f6688" strokeWidth=".35" opacity=".7" /></g></g>
    </svg>
  );
}

export const FirstAccessPage: FC = () => {
  const cardRef = useRef<HTMLElement>(null);
  const introRef = useRef<HTMLDivElement>(null);
  const followerRef = useRef<HTMLDivElement>(null);
  const trailRef = useRef<HTMLCanvasElement>(null);
  const combRef = useRef<HTMLCanvasElement>(null);
  const wD = useRef<HTMLUListElement>(null);
  const wM = useRef<HTMLUListElement>(null);
  const wY = useRef<HTMLUListElement>(null);
  const dateInRef = useRef<HTMLInputElement>(null);
  const finishRef = useRef<HTMLButtonElement>(null);
  const enterRef = useRef<HTMLButtonElement>(null);
  const welcomeRef = useRef<HTMLElement>(null);

  const now = new Date();
  const yMax = now.getFullYear();
  const yMin = yMax - 100;

  const [step, setStep] = useState(1);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [showPw2, setShowPw2] = useState(false);
  const [day, setDay] = useState(15);
  const [month, setMonth] = useState(6);
  const [year, setYear] = useState(2000);
  const [touched, setTouched] = useState(false);
  const [typedOpen, setTypedOpen] = useState(false);
  const [dateText, setDateText] = useState('');
  const [dHint, setDHint] = useState('');
  const [saveHint, setSaveHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [entering, setEntering] = useState(false);
  const [welcomeText, setWelcomeText] = useState('Sua conta está protegida. Vamos começar.');
  const dateRef = useRef({ d: 15, m: 6, y: 2000 });
  const progRef = useRef(0);
  dateRef.current = { d: day, m: month, y: year };

  const rules = { up: /[A-ZÀ-Ý]/.test(pw), len: pw.length >= 8, num: /\d/.test(pw) };
  const match = pw2.length > 0 && pw2 === pw;
  const mismatch = pw2.length > 0 && !match;
  const canNext = rules.up && rules.len && rules.num && match;

  function dateError() {
    const date = new Date(year, month - 1, day);
    if (date > now) return 'Escolha uma data que já passou.';
    return '';
  }

  const canFinish = touched && !dateError() && !busy;

  useEffect(() => {
    const intro = introRef.current;
    if (!intro) return;
    const done = (event: AnimationEvent) => {
      if (event.animationName === 'fa-introOut') intro.remove();
    };
    intro.addEventListener('animationend', done);
    return () => intro.removeEventListener('animationend', done);
  }, []);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    const el = followerRef.current;
    const card = cardRef.current;
    const cv = trailRef.current;
    if (!el || !card || !cv) return;
    const c = cv.getContext('2d');
    if (!c) return;
    const fuzz = el.querySelector('.fa-fuzz');
    if (fuzz && !fuzz.childNodes.length) {
      for (let i = 0; i < 110; i++) {
        const a = i * 2.4;
        const r = Math.sqrt(i / 110);
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        const px = Math.cos(a) * r * 9;
        const py = -6 + Math.sin(a) * r * 10;
        line.setAttribute('x1', String(px));
        line.setAttribute('y1', String(py));
        line.setAttribute('x2', String(px + Math.cos(a) * 2.4));
        line.setAttribute('y2', String(py + Math.sin(a) * 2.4));
        fuzz.appendChild(line);
      }
    }
    const size = () => { cv.width = innerWidth; cv.height = innerHeight; };
    size();
    addEventListener('resize', size);
    let tx = 0, ty = 0, x = 0, y = 0, ang = 90, seen = false, moved = 0;
    const pts: [number, number][] = [];
    let frame = 0;
    const point = (event: PointerEvent) => {
      tx = event.clientX + 30;
      ty = event.clientY + 30;
      if (!seen) { seen = true; x = tx - 200; y = ty - 120; }
      el.classList.add('on');
      const box = card.getBoundingClientRect();
      const cx = event.clientX - box.left;
      const cy = event.clientY - box.top;
      card.style.setProperty('--cx', `${cx}px`);
      card.style.setProperty('--cy', `${cy}px`);
      const flat = event.pointerType === 'touch' || card.contains(document.activeElement) || card.contains(event.target as Node);
      card.style.transition = 'transform .4s ease-out';
      card.style.transform = flat ? '' : `perspective(1100px) rotateY(${Math.max(-4, Math.min(4, (cx / box.width - .5) * 5))}deg) rotateX(${Math.max(-4, Math.min(4, (.5 - cy / box.height) * 5))}deg)`;
    };
    const leave = () => el.classList.remove('on');
    addEventListener('pointermove', point, { passive: true });
    addEventListener('pointerdown', point, { passive: true });
    document.documentElement.addEventListener('mouseleave', leave);
    const tick = (t: number) => {
      const dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy);
      x += dx * .06;
      y += dy * .06;
      if (d > 6) {
        moved = t;
        const goal = Math.atan2(dy, dx) * 180 / Math.PI + 90;
        ang += ((goal - ang + 540) % 360 - 180) * .12;
      }
      const rest = t - moved > 700;
      el.classList.toggle('rest', rest);
      const wx = rest ? 0 : Math.sin(t / 130) * 3 + Math.sin(t / 57) * 1.5;
      const wy = rest ? 0 : Math.cos(t / 170) * 3;
      el.style.transform = `translate(${x + wx}px,${y + wy}px) rotate(${ang}deg)`;
      c.clearRect(0, 0, cv.width, cv.height);
      if (seen && !rest) pts.push([x + wx, y + wy]);
      if (pts.length > 28 || (rest && pts.length)) pts.shift();
      c.fillStyle = '#8b5cf6';
      for (let i = 0; i < pts.length - 8; i += 3) {
        c.globalAlpha = i / pts.length * .7;
        c.beginPath();
        c.arc(pts[i][0], pts[i][1], 1.6, 0, 7);
        c.fill();
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener('resize', size);
      removeEventListener('pointermove', point);
      removeEventListener('pointerdown', point);
      document.documentElement.removeEventListener('mouseleave', leave);
    };
  }, []);

  useEffect(() => {
    const cv = combRef.current;
    if (!cv) return;
    const c = cv.getContext('2d');
    if (!c) return;
    const R = 36;
    let W = 0, Hgt = 0, mx = -999, my = -999, frame = 0;
    const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
    const cells: { x: number; y: number; g: number; d: number }[] = [];
    const size = () => {
      const k = devicePixelRatio || 1;
      W = innerWidth;
      Hgt = innerHeight;
      cv.width = W * k;
      cv.height = Hgt * k;
      c.setTransform(k, 0, 0, k, 0, 0);
      cells.length = 0;
      const w = R * Math.sqrt(3);
      for (let j = 0; j * R * 1.5 < Hgt + R; j++) {
        for (let i = 0; i * w < W + w; i++) {
          const x = i * w + (j % 2) * w / 2;
          const y = j * R * 1.5;
          const n = Math.abs(Math.sin(i * 12.9 + j * 78.2) * 43758.5453) % 1;
          cells.push({ x, y, g: 0, d: .15 + n * .85 });
        }
      }
      if (still) draw();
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
      c.beginPath();
      p.forEach((v) => c.lineTo(v[0], v[1]));
      c.closePath();
    };
    const gray = (l: number) => {
      l = Math.max(0, Math.min(255, Math.round(l)));
      return `rgb(${l},${l},${l + 2})`;
    };
    const draw = () => {
      c.clearRect(0, 0, W, Hgt);
      cells.forEach((h) => {
        const near = Math.max(0, 1 - Math.hypot(h.x - mx, h.y - my) / 230);
        h.g = Math.max(Math.min(1, near * 1.8), h.g * .95);
        if (h.g < .01) return;
        const dx = Math.max(-1, Math.min(1, (h.x - mx) / 230));
        const dy = Math.max(-1, Math.min(1, (h.y - my) / 230));
        const top = pts(h.x, h.y, R - 2);
        const low = pts(h.x - dx * h.d * 8, h.y - dy * h.d * 8 + h.d * 4, (R - 2) * (.88 - h.d * .36));
        c.globalAlpha = h.g;
        for (let i = 0; i < 6; i++) {
          const k = (i + 1) % 6;
          const lit = Math.cos(Math.PI / 3 * i - Math.PI / 3 - Math.PI / 4);
          path([top[i], top[k], low[k], low[i]]);
          c.fillStyle = c.strokeStyle = gray(244 + lit * 11 - h.d * 10);
          c.lineWidth = .6;
          c.fill();
          c.stroke();
        }
        path(low);
        const f = c.createLinearGradient(low[5][0], low[5][1], low[2][0], low[2][1]);
        f.addColorStop(0, gray(253 - h.d * 28));
        f.addColorStop(1, gray(255 - h.d * 8));
        c.fillStyle = f;
        c.fill();
        path(top);
        c.lineWidth = 2;
        c.strokeStyle = '#fff';
        c.stroke();
        path(pts(h.x, h.y, R));
        c.lineWidth = 1;
        c.strokeStyle = '#e9e9ee';
        c.stroke();
        const glow = Math.max(0, 1 - Math.hypot(h.x - mx, h.y - my) / 220);
        if (glow > 0) {
          path(top);
          c.fillStyle = `rgba(139,92,246,${glow * glow * .07})`;
          c.fill();
        }
        c.globalAlpha = 1;
      });
      if (!still) frame = requestAnimationFrame(draw);
    };
    const point = (event: PointerEvent) => { mx = event.clientX; my = event.clientY; };
    const leave = () => { mx = my = -999; };
    addEventListener('pointermove', point, { passive: true });
    addEventListener('pointerdown', point, { passive: true });
    document.documentElement.addEventListener('mouseleave', leave);
    addEventListener('resize', size);
    size();
    if (!still) frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener('resize', size);
      removeEventListener('pointermove', point);
      removeEventListener('pointerdown', point);
      document.documentElement.removeEventListener('mouseleave', leave);
    };
  }, []);

  const dayCount = daysIn(month, year);
  const years = Array.from({ length: yMax - yMin + 1 }, (_, i) => yMax - i);

  function markWheel(el: HTMLUListElement | null, idx: number) {
    if (!el) return;
    Array.from(el.children).forEach((li, i) => li.classList.toggle('sel', i === idx));
  }

  function scrollWheel(el: HTMLUListElement | null, idx: number) {
    if (!el) return;
    progRef.current += 1;
    el.scrollTop = idx * H;
    window.setTimeout(() => { progRef.current = Math.max(0, progRef.current - 1); }, 160);
  }

  function applyDate(nextDay: number, nextMonth: number, nextYear: number, writeText: boolean) {
    const max = daysIn(nextMonth, nextYear);
    const safeDay = Math.min(nextDay, max);
    dateRef.current = { d: safeDay, m: nextMonth, y: nextYear };
    setDay(safeDay);
    setMonth(nextMonth);
    setYear(nextYear);
    setTouched(true);
    if (writeText) setDateText(`${pad(safeDay)}/${pad(nextMonth)}/${nextYear}`);
    const date = new Date(nextYear, nextMonth - 1, safeDay);
    setDHint(date > now ? 'Escolha uma data que já passou.' : '');
    window.setTimeout(() => {
      scrollWheel(wD.current, safeDay - 1);
      scrollWheel(wM.current, nextMonth - 1);
      scrollWheel(wY.current, yMax - nextYear);
      markWheel(wD.current, safeDay - 1);
      markWheel(wM.current, nextMonth - 1);
      markWheel(wY.current, yMax - nextYear);
    }, 0);
  }

  useEffect(() => {
    if (step !== 2) return;
    const wheels: { el: HTMLUListElement | null; key: 'd' | 'm' | 'y' }[] = [
      { el: wD.current, key: 'd' },
      { el: wM.current, key: 'm' },
      { el: wY.current, key: 'y' },
    ];
    const cleanups = wheels.map(({ el, key }) => {
      if (!el) return () => undefined;
      let timer = 0;
      const onScroll = () => {
        markWheel(el, Math.round(el.scrollTop / H));
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          if (progRef.current > 0) return;
          const idx = Math.max(0, Math.min(el.children.length - 1, Math.round(el.scrollTop / H)));
          const value = Number((el.children[idx] as HTMLElement).dataset.v);
          const current = dateRef.current;
          if (key === 'd') applyDate(value, current.m, current.y, true);
          if (key === 'm') applyDate(current.d, value, current.y, true);
          if (key === 'y') applyDate(current.d, current.m, value, true);
        }, 110);
      };
      const onClick = (event: MouseEvent) => {
        const li = (event.target as HTMLElement).closest('li');
        if (!li) return;
        el.scrollTo({ top: Array.from(el.children).indexOf(li) * H, behavior: 'smooth' });
      };
      el.addEventListener('scroll', onScroll, { passive: true });
      el.addEventListener('click', onClick);
      return () => {
        window.clearTimeout(timer);
        el.removeEventListener('scroll', onScroll);
        el.removeEventListener('click', onClick);
      };
    });
    const id = window.setTimeout(() => {
      const current = dateRef.current;
      scrollWheel(wD.current, current.d - 1);
      scrollWheel(wM.current, current.m - 1);
      scrollWheel(wY.current, yMax - current.y);
      markWheel(wD.current, current.d - 1);
      markWheel(wM.current, current.m - 1);
      markWheel(wY.current, yMax - current.y);
    }, 50);
    return () => {
      window.clearTimeout(id);
      cleanups.forEach((off) => off());
    };
  }, [step, dayCount, yMax]);

  function onTyped(value: string) {
    const digits = value.replace(/\D/g, '').slice(0, 8);
    let shown = digits;
    if (digits.length > 4) shown = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
    else if (digits.length > 2) shown = `${digits.slice(0, 2)}/${digits.slice(2)}`;
    setDateText(shown);
    if (digits.length < 8) {
      setTouched(false);
      setDHint('');
      return;
    }
    const d = Number(digits.slice(0, 2));
    const m = Number(digits.slice(2, 4));
    const y = Number(digits.slice(4));
    if (m < 1 || m > 12 || y < yMin || y > yMax || d < 1 || d > daysIn(m, y)) {
      setTouched(false);
      setDHint('Essa data não existe. Confira o dia, o mês e o ano.');
      return;
    }
    applyDate(d, m, y, false);
  }

  async function finish() {
    if (!canFinish) return;
    setBusy(true);
    setSaveHint('');
    try {
      let response: Response | null = null;
      for (let attempt = 0; attempt < 12; attempt += 1) {
        try {
          response = await fetch('/api/first-access', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password: pw, birthDate: `${year}-${pad(month)}-${pad(day)}` }),
          });
          if (response.ok || response.status === 400 || response.status === 401) break;
        } catch {
          response = null;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 500 + attempt * 150));
      }
      if (!response?.ok) {
        setSaveHint(response?.status === 401 ? 'Entre novamente para continuar.' : 'Ainda estou salvando. Tente de novo.');
        setBusy(false);
        return;
      }
      const saved = await response.json().catch(() => ({})) as { remember?: string };
      rememberFirstAccess(actor().id, `${year}-${pad(month)}-${pad(day)}`, actor().email);
      if (saved.remember) rememberPasswordToken(actor().email, saved.remember);
      const button = finishRef.current;
      const welcome = welcomeRef.current;
      if (button && welcome) {
        const box = button.getBoundingClientRect();
        welcome.style.setProperty('--x', `${box.left + box.width / 2}px`);
        welcome.style.setProperty('--y', `${box.top + box.height / 2}px`);
      }
      setWelcomeText(`Senha criada e nascimento registrado em ${pad(day)}/${pad(month)}/${year}. Sua conta está pronta.`);
      welcome?.classList.add('run');
    } catch {
      setSaveHint('Não foi possível salvar agora. Tente de novo.');
    }
    setBusy(false);
  }

  async function enter() {
    if (entering) return;
    setEntering(true);
    const birthDate = `${year}-${pad(month)}-${pad(day)}`;
    try {
      await loadInstitution();
    } catch {
      setSaveHint('Não foi possível abrir a plataforma agora. Tente de novo.');
      setEntering(false);
      return;
    }
    rememberFirstAccess(actor().id, birthDate, actor().email);
    markFirstAccessDone(actor().id, birthDate);
  }

  return (
    <div className="fa-root">
      <div className="intro" id="fa-intro" ref={introRef} aria-hidden="true" />
      <canvas id="fa-comb" ref={combRef} aria-hidden="true" />
      <canvas id="fa-trail" ref={trailRef} aria-hidden="true" />
      <div className="follower" id="fa-follower" ref={followerRef} aria-hidden="true"><BeeMark /></div>
      <main className="card" id="fa-card" ref={cardRef}>
        <div className="top">
          <div className="brand">Primeiro acesso</div>
          <span className="step">{step} de 2</span>
        </div>
        <div className="bar"><i style={{ width: step === 2 ? '100%' : '50%' }} /></div>
        <div className="track" style={{ transform: step === 2 ? 'translateX(-50%)' : 'translateX(0)' }}>
          <section className="panel" id="fa-p1" aria-hidden={step !== 1}>
            <h1>Crie sua nova senha</h1>
            <p className="sub">Escolha uma senha só sua para proteger o acesso à plataforma.</p>
            <label htmlFor="fa-pw">Nova senha</label>
            <div className="field">
              <input id="fa-pw" type={showPw ? 'text' : 'password'} autoComplete="new-password" placeholder="Digite sua senha" value={pw} onChange={(event) => setPw(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && canNext) setStep(2); }} />
              <button className="eye" type="button" aria-label={showPw ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setShowPw((value) => !value)}>{showPw ? EYE_OFF : EYE}</button>
            </div>
            <div className="rules" aria-live="polite">
              <span className={`rule${rules.up ? ' on' : ''}`}><svg viewBox="0 0 16 16"><circle className="dot" cx="8" cy="8" r="6.5" /><path className="tick" d="M5 8.2l2.2 2.2L11 6" /></svg>Letra maiúscula</span>
              <span className={`rule${rules.len ? ' on' : ''}`}><svg viewBox="0 0 16 16"><circle className="dot" cx="8" cy="8" r="6.5" /><path className="tick" d="M5 8.2l2.2 2.2L11 6" /></svg>8 caracteres ou mais</span>
              <span className={`rule${rules.num ? ' on' : ''}`}><svg viewBox="0 0 16 16"><circle className="dot" cx="8" cy="8" r="6.5" /><path className="tick" d="M5 8.2l2.2 2.2L11 6" /></svg>Número</span>
            </div>
            <label htmlFor="fa-pw2">Confirmar senha</label>
            <div className="field">
              <input id="fa-pw2" className={mismatch ? 'bad' : ''} type={showPw2 ? 'text' : 'password'} autoComplete="new-password" placeholder="Repita a senha" value={pw2} onChange={(event) => setPw2(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && canNext) setStep(2); }} />
              <button className="eye" type="button" aria-label={showPw2 ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setShowPw2((value) => !value)}>{showPw2 ? EYE_OFF : EYE}</button>
            </div>
            <div className="hint">{mismatch ? 'As senhas ainda não são iguais.' : ''}</div>
            <button className="btn" type="button" disabled={!canNext} onClick={() => setStep(2)}>Continuar</button>
          </section>
          <section className="panel" id="fa-p2" aria-hidden={step !== 2}>
            <h1>Qual é a sua data de nascimento?</h1>
            <p className="sub">Role para escolher ou digite a data logo abaixo.</p>
            <div className="picker" role="group" aria-label="Data de nascimento">
              <ul className="wheel" ref={wD} aria-label="Dia">
                {Array.from({ length: dayCount }, (_, i) => <li key={i + 1} data-v={i + 1} className={day === i + 1 ? 'sel' : ''}>{pad(i + 1)}</li>)}
              </ul>
              <ul className="wheel" ref={wM} aria-label="Mês">
                {MESES.map((name, i) => <li key={name} data-v={i + 1} className={month === i + 1 ? 'sel' : ''}>{name}</li>)}
              </ul>
              <ul className="wheel" ref={wY} aria-label="Ano">
                {years.map((item) => <li key={item} data-v={item} className={year === item ? 'sel' : ''}>{item}</li>)}
              </ul>
            </div>
            <button className="toggle" type="button" aria-expanded={typedOpen} aria-controls="fa-typedBox" onClick={() => {
              const open = !typedOpen;
              setTypedOpen(open);
              if (open) window.setTimeout(() => dateInRef.current?.focus({ preventScroll: true }), 300);
            }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z" /></svg>
              <span>{typedOpen ? 'Usar o seletor' : 'Digitar a data'}</span>
            </button>
            <div className={`reveal${typedOpen ? ' open' : ''}`} id="fa-typedBox" inert={!typedOpen}>
              <div>
                <div className="field typed">
                  <input ref={dateInRef} id="fa-dateIn" inputMode="numeric" maxLength={10} placeholder="DD/MM/AAAA" aria-label="Data de nascimento digitada" autoComplete="bday" value={dateText} onChange={(event) => onTyped(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && canFinish) void finish(); }} />
                </div>
              </div>
            </div>
            <div className="hint" id="fa-dHint">{dHint || saveHint}</div>
            <button className="btn" ref={finishRef} type="button" disabled={!canFinish} onClick={() => void finish()}>{busy ? 'Entrando' : 'Concluir e entrar'}</button>
            <button className="back" type="button" onClick={() => setStep(1)}>Voltar</button>
          </section>
        </div>
      </main>
      <section className="welcome" ref={welcomeRef} aria-live="polite">
        <div className="w-inner">
          <div className="seal"><svg viewBox="0 0 48 48"><path d="M13 25l8 8 14-17" /></svg></div>
          <h2>Tudo pronto!</h2>
          <p>{welcomeText}</p>
          <button className="btn" ref={enterRef} type="button" disabled={entering} onClick={() => void enter()}>{entering ? 'Entrando' : 'Entrar'}</button>
        </div>
      </section>
    </div>
  );
};
