import { login } from '@/lib/session';
import { type FC, type FormEvent, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import './login.css';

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

function Logo() {
  return (
    <div className="login-logo">
      <img src="/marca-unica.png" alt="" />
      <span>Única<b>Conecta</b></span>
    </div>
  );
}

function MailIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 7l9 6 9-6" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 018 0v3" />
    </svg>
  );
}

function BeeMark() {
  return (
    <svg viewBox="-50 -50 100 100">
      <defs>
        <radialGradient id="login-ab" cx=".4" cy=".35" r=".75"><stop stopColor="#a5b4fc" /><stop offset=".6" stopColor="#4a3df0" /><stop offset="1" stopColor="#14105e" /></radialGradient>
        <radialGradient id="login-th" cx=".4" cy=".35" r=".7"><stop stopColor="#818cf8" /><stop offset="1" stopColor="#15114d" /></radialGradient>
        <linearGradient id="login-wg"><stop stopColor="#c9d0ee" stopOpacity=".75" /><stop offset="1" stopColor="#fff" stopOpacity=".25" /></linearGradient>
        <clipPath id="login-ac"><path d="M0 2C11 2 14 13 12 22C10 32 4 39 0 42C-4 39-10 32-12 22C-14 13-11 2 0 2Z" /></clipPath>
      </defs>
      <g fill="none" stroke="#181350" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M-6-12L-15-18L-18-27L-21-30M-8-5L-20-3L-25 6L-29 8M-6 1L-15 12L-16 27L-20 33" />
        <path d="M-6-12L-15-18L-18-27L-21-30M-8-5L-20-3L-25 6L-29 8M-6 1L-15 12L-16 27L-20 33" transform="scale(-1 1)" />
        <path d="M-3-24L-8-33L-17-39M3-24L8-33L17-39" strokeWidth="1.1" />
      </g>
      <path d="M0 2C11 2 14 13 12 22C10 32 4 39 0 42C-4 39-10 32-12 22C-14 13-11 2 0 2Z" fill="url(#login-ab)" />
      <g clipPath="url(#login-ac)" fill="none" stroke="#0f0d3a">
        <path d="M-16 13Q0 18 16 13" strokeWidth="4.5" />
        <path d="M-16 23Q0 29 16 23" strokeWidth="5.5" />
        <path d="M-16 33Q0 39 16 33" strokeWidth="6" />
      </g>
      <ellipse cy="-6" rx="9" ry="10" fill="url(#login-th)" />
      <ellipse cy="-19" rx="7" ry="6" fill="#1c1670" />
      <g fill="#0d0a08">
        <ellipse cx="-5.6" cy="-19.5" rx="2.8" ry="4.8" transform="rotate(22 -5.6 -19.5)" />
        <ellipse cx="5.6" cy="-19.5" rx="2.8" ry="4.8" transform="rotate(-22 5.6 -19.5)" />
      </g>
      <g transform="translate(5 -8)"><g className="w"><path d="M0 0C10-9 33-14 41-7C45-1 34 5 22 5C12 6 4 4 0 0Z" fill="url(#login-wg)" stroke="#868cb0" strokeWidth=".5" /><path d="M0 0Q20-7 39-6M3 0Q18-1 32 2M12-3Q22-9 32-10" fill="none" stroke="#666c8a" strokeWidth=".35" opacity=".7" /></g></g>
      <g transform="translate(-5 -8) scale(-1 1)"><g className="w"><path d="M0 0C10-9 33-14 41-7C45-1 34 5 22 5C12 6 4 4 0 0Z" fill="url(#login-wg)" stroke="#868cb0" strokeWidth=".5" /><path d="M0 0Q20-7 39-6M3 0Q18-1 32 2M12-3Q22-9 32-10" fill="none" stroke="#666c8a" strokeWidth=".35" opacity=".7" /></g></g>
    </svg>
  );
}

type CombCell = { x: number; y: number; g: number; d: number };
type CombHandle = { mx: number; my: number; draw: () => void; resize: () => void };

function createComb(pane: HTMLElement, canvas: HTMLCanvasElement): CombHandle {
  const context = canvas.getContext('2d');
  const radius = 84;
  const depth = (radius / 36) * 8;
  let width = 0;
  let height = 0;
  let cells: CombCell[] = [];
  const handle: CombHandle = {
    mx: -999,
    my: -999,
    resize() {
      if (!context) return;
      const scale = window.devicePixelRatio || 1;
      width = pane.clientWidth;
      height = pane.clientHeight;
      canvas.width = width * scale;
      canvas.height = height * scale;
      context.setTransform(scale, 0, 0, scale, 0, 0);
      cells = [];
      const step = radius * Math.sqrt(3);
      for (let row = 0; row * radius * 1.5 < height + radius; row += 1) {
        for (let col = 0; col < width / step + 2; col += 1) {
          const noise = Math.abs(Math.sin(col * 12.9 + row * 78.2) * 43758.5453) % 1;
          cells.push({ x: col * step + (row % 2) * step / 2, y: row * radius * 1.5, g: 0, d: 0.15 + noise * 0.85 });
        }
      }
    },
    draw() {
      if (!context) return;
      context.clearRect(0, 0, width, height);
      const reach = radius * 5;
      const hex = (x: number, y: number, size: number) => {
        const points: [number, number][] = [];
        for (let i = 0; i < 6; i += 1) {
          const angle = (Math.PI / 3) * i - Math.PI / 2;
          points.push([x + Math.cos(angle) * size, y + Math.sin(angle) * size]);
        }
        return points;
      };
      const path = (points: [number, number][]) => {
        context.beginPath();
        points.forEach((point) => context.lineTo(point[0], point[1]));
        context.closePath();
      };
      const tone = (value: number) => {
        const level = Math.max(0, Math.min(255, Math.round(value)));
        return `rgb(${level - 4},${level - 4},${level})`;
      };
      cells.forEach((cell) => {
        const dist = Math.hypot(cell.x - handle.mx, cell.y - handle.my);
        const near = Math.max(0, 1 - dist / reach);
        cell.g = Math.max(Math.min(1, near * 1.8), cell.g * 0.95);
        if (cell.g < 0.01) return;
        const dx = Math.max(-1, Math.min(1, (cell.x - handle.mx) / reach));
        const dy = Math.max(-1, Math.min(1, (cell.y - handle.my) / reach));
        const top = hex(cell.x, cell.y, radius - 2);
        const low = hex(cell.x - dx * cell.d * depth, cell.y - dy * cell.d * depth + (cell.d * depth) / 2, (radius - 2) * (0.88 - cell.d * 0.36));
        context.globalAlpha = cell.g;
        for (let i = 0; i < 6; i += 1) {
          const next = (i + 1) % 6;
          const lit = Math.cos((Math.PI / 3) * i - Math.PI / 3 - Math.PI / 4);
          path([top[i], top[next], low[next], low[i]]);
          context.fillStyle = context.strokeStyle = tone(240 + lit * 12 - cell.d * 14);
          context.lineWidth = 0.6;
          context.fill();
          context.stroke();
        }
        path(low);
        const fill = context.createLinearGradient(low[5][0], low[5][1], low[2][0], low[2][1]);
        fill.addColorStop(0, tone(250 - cell.d * 30));
        fill.addColorStop(1, tone(255 - cell.d * 8));
        context.fillStyle = fill;
        context.fill();
        path(top);
        context.lineWidth = 2.5;
        context.strokeStyle = '#fff';
        context.stroke();
        path(hex(cell.x, cell.y, radius));
        context.lineWidth = 1;
        context.strokeStyle = '#e1e4f5';
        context.stroke();
        const glow = Math.max(0, 1 - dist / (reach * 0.95));
        if (glow > 0) {
          path(top);
          context.fillStyle = `rgba(116,102,245,${glow * glow * 0.1})`;
          context.fill();
        }
        context.globalAlpha = 1;
      });
    },
  };
  handle.resize();
  return handle;
}

export const LoginPage: FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const recover = location.hash === '#recuperar';
  const frameRef = useRef<HTMLElement>(null);
  const loginPaneRef = useRef<HTMLElement>(null);
  const recoverPaneRef = useRef<HTMLElement>(null);
  const loginCombRef = useRef<HTMLCanvasElement>(null);
  const recoverCombRef = useRef<HTMLCanvasElement>(null);
  const beeRef = useRef<HTMLDivElement>(null);
  const visualRef = useRef<HTMLElement>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetOk, setResetOk] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  function go(hash: 'entrar' | 'recuperar') {
    navigate({ pathname: '/login', hash: hash === 'recuperar' ? '#recuperar' : '' }, { replace: true });
  }

  async function submitLogin(event: FormEvent) {
    event.preventDefault();
    setLoginError('');
    if (!email.trim() || !password.trim()) {
      setLoginError('Preencha e-mail e senha.');
      return;
    }
    setLoginBusy(true);
    try {
      await login(email.trim(), password);
      navigate('/', { replace: true });
    } catch (error) {
      setLoginError(error instanceof Error && error.message === 'unavailable'
        ? 'Não foi possível entrar agora. Tente de novo em instantes.'
        : 'Usuário ou senha incorretos.');
    } finally {
      setLoginBusy(false);
    }
  }

  function submitReset(event: FormEvent) {
    event.preventDefault();
    setResetError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resetEmail.trim())) {
      setResetError('Digite um endereço de e-mail válido.');
      return;
    }
    setResetBusy(true);
    window.setTimeout(() => {
      setResetBusy(false);
      setResetOk(true);
    }, 700);
  }

  useEffect(() => {
    const videos = visualRef.current?.querySelectorAll('video') ?? [];
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    videos.forEach((video) => {
      if (still) video.pause();
      else void video.play().catch(() => undefined);
    });
  }, []);

  useEffect(() => {
    const frame = frameRef.current;
    const loginPane = loginPaneRef.current;
    const recoverPane = recoverPaneRef.current;
    const loginCanvas = loginCombRef.current;
    const recoverCanvas = recoverCombRef.current;
    const bee = beeRef.current;
    if (!frame || !loginPane || !recoverPane || !loginCanvas || !recoverCanvas || !bee) return;

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const combs = [
      { pane: loginPane, comb: createComb(loginPane, loginCanvas) },
      { pane: recoverPane, comb: createComb(recoverPane, recoverCanvas) },
    ];
    const resize = () => combs.forEach((item) => item.comb.resize());
    window.addEventListener('resize', resize);
    const observers = combs.map((item) => {
      const observer = new ResizeObserver(() => item.comb.resize());
      observer.observe(item.pane);
      return observer;
    });

    let frameId = 0;
    const draw = () => {
      combs.forEach((item) => item.comb.draw());
      if (!still) frameId = window.requestAnimationFrame(draw);
    };
    draw();

    let tx = 0;
    let ty = 0;
    let x = 0;
    let y = 0;
    let ang = 90;
    let seen = false;
    let moved = 0;
    let beeId = 0;

    const over = (el: HTMLElement, event: PointerEvent) => {
      const box = el.getBoundingClientRect();
      return event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
    };
    const leave = () => {
      combs.forEach((item) => {
        item.comb.mx = -999;
        item.comb.my = -999;
      });
      bee.classList.remove('on');
    };
    const point = (event: PointerEvent) => {
      if (!over(frame, event)) {
        leave();
        return;
      }
      let hit = false;
      combs.forEach((item) => {
        const box = item.pane.getBoundingClientRect();
        const inside = over(item.pane, event);
        item.comb.mx = inside ? event.clientX - box.left : -999;
        item.comb.my = inside ? event.clientY - box.top : -999;
        hit = hit || inside;
      });
      if (!hit) {
        bee.classList.remove('on');
        return;
      }
      tx = event.clientX + 30;
      ty = event.clientY + 30;
      if (!seen) {
        seen = true;
        x = tx - 160;
        y = ty - 100;
      }
      if (!still) bee.classList.add('on');
    };
    const tick = (time: number) => {
      const dx = tx - x;
      const dy = ty - y;
      const dist = Math.hypot(dx, dy);
      x += dx * 0.07;
      y += dy * 0.07;
      if (dist > 6) {
        moved = time;
        ang += ((((Math.atan2(dy, dx) * 180) / Math.PI + 90 - ang + 540) % 360) - 180) * 0.12;
      }
      const rest = time - moved > 700;
      bee.classList.toggle('rest', rest);
      const wx = rest ? 0 : Math.sin(time / 130) * 3;
      const wy = rest ? 0 : Math.cos(time / 170) * 3;
      bee.style.transform = `translate(${x + wx}px, ${y + wy}px) rotate(${ang}deg)`;
      beeId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', point, { passive: true });
    window.addEventListener('pointerdown', point, { passive: true });
    document.documentElement.addEventListener('mouseleave', leave);
    window.addEventListener('blur', leave);
    if (!still) beeId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(frameId);
      window.cancelAnimationFrame(beeId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', point);
      window.removeEventListener('pointerdown', point);
      document.documentElement.removeEventListener('mouseleave', leave);
      window.removeEventListener('blur', leave);
      observers.forEach((observer) => observer.disconnect());
    };
  }, []);

  return (
    <div className="login-screen">
      <div className="login-bee" ref={beeRef} aria-hidden="true"><BeeMark /></div>
      <main className={`login-frame${recover ? ' is-recover' : ''}`} ref={frameRef}>
        <div className="login-track">
          <section className="login-pane login-pane-login" ref={loginPaneRef} aria-hidden={recover} inert={recover}>
            <canvas className="login-comb" ref={loginCombRef} aria-hidden="true" />
            <form className="login-form" onSubmit={(event) => void submitLogin(event)} noValidate>
              <Logo />
              <p className="login-lead">Acesse o painel de atendimento da sua operação.</p>
              {loginError ? <p className="login-msg err" role="alert">{loginError}</p> : null}
              <label htmlFor="em">E-mail</label>
              <div className="login-fld">
                <MailIcon />
                <input id="em" type="text" autoComplete="username" placeholder="Digite seu e-mail" value={email} onChange={(event) => setEmail(event.target.value)} />
              </div>
              <label htmlFor="pw">Senha</label>
              <div className="login-fld">
                <LockIcon />
                <input id="pw" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Digite sua senha" value={password} onChange={(event) => setPassword(event.target.value)} />
                <button className="login-eye" type="button" aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setShowPassword((value) => !value)}>
                  {showPassword ? EYE_OFF : EYE}
                </button>
              </div>
              <button className="login-forgot" type="button" onClick={() => go('recuperar')}>Esqueci minha senha</button>
              <button className="login-btn" type="submit" disabled={loginBusy}>{loginBusy ? 'Entrando…' : 'Entrar'}</button>
              <div className="login-or">ou</div>
              <button className="login-google" type="button" onClick={() => setLoginError('O login com Google ainda não está disponível. Entre com e-mail e senha.')}>
                <svg viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" /><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z" /><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 010-9.4l-7.9-6.1a24 24 0 000 21.6l7.9-6.1z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" /></svg>
                Continuar com Google
              </button>
            </form>
          </section>

          <section className="login-visual" ref={visualRef}>
            <div className="login-visual-half left">
              <div className="login-vmedia" />
              <video className="login-vvideo" muted loop playsInline preload="auto" poster="/login/sydney-loop.jpg" aria-hidden="true">
                <source src="/login/sydney-loop.mp4" type="video/mp4" />
              </video>
              <div className="login-vshade" />
              <div className="login-glass g1" aria-hidden={recover} inert={recover}>
                <Logo />
                <h2>Recupere seu <span>acesso</span></h2>
                <p>Informe o e-mail vinculado ao seu perfil para receber as instruções de redefinição da senha.</p>
                <button className="login-ghost" type="button" onClick={() => go('recuperar')}>Esqueci minha senha →</button>
              </div>
            </div>
            <div className="login-visual-half right">
              <div className="login-vmedia" />
              <video className="login-vvideo" muted loop playsInline preload="auto" poster="/login/sydney-loop.jpg" aria-hidden="true">
                <source src="/login/sydney-loop.mp4" type="video/mp4" />
              </video>
              <div className="login-vshade" />
              <div className="login-glass g2" aria-hidden={!recover} inert={!recover}>
                <Logo />
                <h2>Já possui <span>acesso?</span></h2>
                <p>Volte para entrar com o e-mail e a senha do colaborador, ou continue com o Google se a conta estiver vinculada.</p>
                <button className="login-ghost" type="button" onClick={() => go('entrar')}>← Voltar para entrar</button>
              </div>
            </div>
          </section>

          <section className="login-pane login-pane-recover" ref={recoverPaneRef} aria-hidden={!recover} inert={!recover}>
            <canvas className="login-comb" ref={recoverCombRef} aria-hidden="true" />
            <form className="login-form" onSubmit={submitReset} noValidate>
              <Logo />
              <h1>Recupere seu acesso</h1>
              <p className="login-lead">Informe o e-mail vinculado ao seu perfil para receber instruções.</p>
              {resetOk ? <p className="login-msg ok" role="status">Se este e-mail estiver no cadastro, peça à gestão para redefinir a senha.</p> : (
                <div>
                  {resetError ? <p className="login-msg err" role="alert">{resetError}</p> : null}
                  <label htmlFor="rem">E-mail</label>
                  <div className="login-fld">
                    <MailIcon />
                    <input id="rem" type="email" autoComplete="email" placeholder="Digite seu e-mail" value={resetEmail} onChange={(event) => { setResetEmail(event.target.value); setResetError(''); }} />
                  </div>
                  <button className="login-btn" type="submit" disabled={resetBusy}>{resetBusy ? 'Enviando…' : 'Enviar instruções'}</button>
                </div>
              )}
              <button className="login-back" type="button" onClick={() => go('entrar')}>← Voltar para entrar</button>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
};
