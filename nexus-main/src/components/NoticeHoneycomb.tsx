import { useEffect, useRef, type FC } from 'react';

type Cell = { x: number; y: number; g: number; d: number };

export const NoticeHoneycomb: FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const card = canvas?.parentElement;
    const context = canvas?.getContext('2d');
    if (!canvas || !card || !context) return;
    const radius = 28;
    const depth = (radius / 36) * 8;
    let width = 0;
    let height = 0;
    let cells: Cell[] = [];
    let mx = -999;
    let my = -999;
    let frame = 0;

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
    const resize = () => {
      const scale = window.devicePixelRatio || 1;
      width = card.clientWidth;
      height = card.clientHeight;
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
    };
    const draw = () => {
      context.clearRect(0, 0, width, height);
      const reach = radius * 2.2;
      cells.forEach((cell) => {
        const dist = Math.hypot(cell.x - mx, cell.y - my);
        const near = Math.max(0, 1 - dist / reach);
        cell.g = Math.max(Math.min(1, near * 1.8), cell.g * 0.95);
        if (cell.g < 0.01) return;
        const dx = Math.max(-1, Math.min(1, (cell.x - mx) / reach));
        const dy = Math.max(-1, Math.min(1, (cell.y - my) / reach));
        const top = hex(cell.x, cell.y, radius - 2);
        const low = hex(cell.x - dx * cell.d * depth, cell.y - dy * cell.d * depth + cell.d * depth / 2, (radius - 2) * (0.88 - cell.d * 0.36));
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
      frame = window.requestAnimationFrame(draw);
    };
    const move = (event: PointerEvent) => {
      const box = card.getBoundingClientRect();
      mx = event.clientX - box.left;
      my = event.clientY - box.top;
    };
    const leave = () => {
      mx = -999;
      my = -999;
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(card);
    card.addEventListener('pointermove', move);
    card.addEventListener('pointerleave', leave);
    frame = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      card.removeEventListener('pointermove', move);
      card.removeEventListener('pointerleave', leave);
    };
  }, []);

  return <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />;
};
