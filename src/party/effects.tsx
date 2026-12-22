import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';

/** Design-system colours only: white, ink, amber and the darker green, all readable on brand green. */
const CONFETTI_COLOURS = ['#FFFFFF', '#FFFFFF', '#111111', '#F5A524', '#0A7A3C'];

export interface ConfettiHandle {
  /** Burst from a point given as fractions of the screen (0-1). */
  burst: (x: number, y: number, count?: number) => void;
}

interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  w: number;
  h: number;
  colour: string;
  life: number;
}

/** Canvas confetti for the wall's show moments. Idle when nothing is falling. */
export const Confetti = forwardRef<ConfettiHandle>((_, ref) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pieces = useRef<Piece[]>([]);
  const frame = useRef<number | null>(null);

  const tick = () => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const { width, height } = el;
    ctx.clearRect(0, 0, width, height);
    pieces.current = pieces.current.filter((p) => p.y < height + 40 && p.life > 0);
    for (const p of pieces.current) {
      p.vy += height * 0.00035;
      p.vx *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      p.life -= 1;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.colour;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.rot * 1.7)));
      ctx.restore();
    }
    frame.current = pieces.current.length > 0 ? requestAnimationFrame(tick) : null;
  };

  useImperativeHandle(ref, () => ({
    burst(fx, fy, count = 140) {
      const el = canvas.current;
      if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      el.width = el.clientWidth * (window.devicePixelRatio > 1 ? 1.5 : 1);
      el.height = el.clientHeight * (window.devicePixelRatio > 1 ? 1.5 : 1);
      const unit = el.width / 100;
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1;
        const speed = unit * (0.6 + Math.random() * 1.6);
        pieces.current.push({
          x: fx * el.width,
          y: fy * el.height,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          rot: Math.random() * Math.PI,
          vr: (Math.random() - 0.5) * 0.35,
          w: unit * (0.5 + Math.random() * 0.5),
          h: unit * (0.8 + Math.random() * 0.8),
          colour: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
          life: 420,
        });
      }
      if (frame.current === null) frame.current = requestAnimationFrame(tick);
    },
  }));

  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);

  return <canvas ref={canvas} className="w-confetti" aria-hidden="true" />;
});
Confetti.displayName = 'Confetti';

/** Gentle snowfall behind everything on the wall. */
export const Snow: React.FC<{ count?: number }> = ({ count = 46 }) => {
  const flakes = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const size = 0.25 + Math.random() * 0.75;
        return {
          key: i,
          style: {
            left: `${Math.random() * 100}%`,
            width: `calc(var(--u) * ${size})`,
            height: `calc(var(--u) * ${size})`,
            animationDuration: `${9 + Math.random() * 12}s`,
            animationDelay: `${-Math.random() * 20}s`,
            '--drift': `${(Math.random() - 0.5) * 12}vw`,
          } as React.CSSProperties,
        };
      }),
    [count],
  );
  return (
    <div className="w-snow" aria-hidden="true">
      {flakes.map((flake) => (
        <span key={flake.key} className="w-flake" style={flake.style} />
      ))}
    </div>
  );
};
