'use client';

import { useEffect, useRef } from 'react';
import { seasonalEffectFor } from '@/lib/seasonal';
import { useSeasonalEffects } from './use-seasonal-effects';

type Flake = {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  phase: number;
  alpha: number;
};

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  color: string;
  size: number;
};

type Rocket = {
  x: number;
  y: number;
  vy: number;
  targetY: number;
  color: string;
};

const PALETTE = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#a855f7', '#ec4899', '#facc15'];

export function SeasonalEffect({ siteEnabled }: { siteEnabled: boolean }) {
  const [userEnabled] = useSeasonalEffects();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!siteEnabled || !userEnabled) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const effect = seasonalEffectFor();
    if (!effect) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    let raf = 0;

    if (effect === 'snow') {
      const count = Math.min(80, Math.max(36, Math.round(width / 18)));
      const flakes: Flake[] = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1.2 + Math.random() * 2.4,
        vy: 0.45 + Math.random() * 1.0,
        vx: (Math.random() - 0.5) * 0.35,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.35 + Math.random() * 0.5,
      }));

      let t = 0;
      const tick = () => {
        t += 0.015;
        ctx.clearRect(0, 0, width, height);
        const light = document.documentElement.dataset.kMode === 'light';
        const rgb = light ? '148, 163, 184' : '255, 255, 255';
        for (const f of flakes) {
          f.y += f.vy;
          f.x += f.vx + Math.sin(t + f.phase) * 0.3;
          if (f.y > height + 6) {
            f.y = -6;
            f.x = Math.random() * width;
          }
          if (f.x > width + 6) f.x = -6;
          else if (f.x < -6) f.x = width + 6;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${rgb}, ${f.alpha})`;
          ctx.fill();
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    } else {
      const rockets: Rocket[] = [];
      const sparks: Spark[] = [];
      let nextLaunch = 20;

      const burst = (x: number, y: number, color: string) => {
        const n = 36 + Math.floor(Math.random() * 20);
        for (let i = 0; i < n; i++) {
          const angle = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.2;
          const speed = 1.4 + Math.random() * 3.6;
          sparks.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            alpha: 1,
            color,
            size: 1.5 + Math.random() * 1.4,
          });
        }
      };

      const tick = () => {
        ctx.clearRect(0, 0, width, height);
        if (--nextLaunch <= 0) {
          rockets.push({
            x: width * (0.15 + Math.random() * 0.7),
            y: height + 10,
            vy: -(6.5 + Math.random() * 3.5),
            targetY: height * (0.15 + Math.random() * 0.4),
            color: PALETTE[Math.floor(Math.random() * PALETTE.length)]!,
          });
          nextLaunch = 35 + Math.floor(Math.random() * 55);
        }

        for (let i = rockets.length - 1; i >= 0; i--) {
          const r = rockets[i]!;
          r.y += r.vy;
          r.vy *= 0.985;
          ctx.fillStyle = r.color;
          ctx.fillRect(r.x - 1, r.y - 3, 2, 6);
          if (r.y <= r.targetY || r.vy > -1.2) {
            burst(r.x, r.y, r.color);
            rockets.splice(i, 1);
          }
        }

        for (let i = sparks.length - 1; i >= 0; i--) {
          const s = sparks[i]!;
          s.x += s.vx;
          s.y += s.vy;
          s.vy += 0.045;
          s.vx *= 0.985;
          s.alpha -= 0.015;
          if (s.alpha <= 0) {
            sparks.splice(i, 1);
            continue;
          }
          ctx.globalAlpha = s.alpha;
          ctx.fillStyle = s.color;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [siteEnabled, userEnabled]);

  if (!siteEnabled || !userEnabled) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50"
    />
  );
}
