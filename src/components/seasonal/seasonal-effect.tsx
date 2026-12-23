'use client';

import { useEffect, useRef } from 'react';
import {
  advanceRocket,
  advanceSnow,
  advanceSpark,
  type RocketMotion,
  type SnowMotion,
  type SparkMotion,
} from '@/lib/seasonal';
import { useSeasonalEffects } from './use-seasonal-effects';
import { useSeasonalEffect } from './seasonal-store';

// Clamp a resumed/background delta so a long pause never teleports particles.
const MAX_STEP_S = 0.05;
// A rocket that has slowed below 1.2 px/frame (72 px/s) bursts instead of stalling.
const ROCKET_BURST_VY_PX_PER_S = 1.2 * 60;

type Flake = SnowMotion & { r: number; alpha: number };
type Spark = SparkMotion & { color: string; size: number };
type Rocket = RocketMotion & { color: string };

const PALETTE = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#a855f7', '#ec4899', '#facc15'];

export function SeasonalEffect({ siteEnabled }: { siteEnabled: boolean }) {
  const [userEnabled] = useSeasonalEffects();
  const effect = useSeasonalEffect();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!siteEnabled || !userEnabled || effect === null) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reducedMotion.matches) return;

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
    let running = true;
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };
    const onMotionChange = (e: MediaQueryListEvent) => {
      if (e.matches) stop();
    };
    reducedMotion.addEventListener('change', onMotionChange);

    const loop = (step: (dt: number, elapsed: number) => void) => {
      let last: number | null = null;
      let elapsed = 0;
      const tick = (now: number) => {
        if (!running) return;
        if (last === null) last = now;
        const dt = Math.min((now - last) / 1000, MAX_STEP_S);
        last = now;
        step(dt, elapsed);
        elapsed += dt;
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };

    if (effect === 'snow') {
      const count = Math.min(80, Math.max(36, Math.round(width / 18)));
      const flakes: Flake[] = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1.2 + Math.random() * 2.4,
        vy: (0.45 + Math.random() * 1.0) * 60,
        vx: (Math.random() - 0.5) * 0.35 * 60,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.35 + Math.random() * 0.5,
      }));

      loop((dt, elapsed) => {
        ctx.clearRect(0, 0, width, height);
        const light = document.documentElement.dataset.kMode === 'light';
        const rgb = light ? '148, 163, 184' : '255, 255, 255';
        for (const f of flakes) {
          advanceSnow(f, dt, elapsed);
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
      });
    } else {
      const rockets: Rocket[] = [];
      const sparks: Spark[] = [];
      let nextLaunch = 20 / 60; // seconds

      const burst = (x: number, y: number, color: string) => {
        const n = 36 + Math.floor(Math.random() * 20);
        for (let i = 0; i < n; i++) {
          const angle = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.2;
          const speed = (1.4 + Math.random() * 3.6) * 60;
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

      loop((dt) => {
        ctx.clearRect(0, 0, width, height);
        nextLaunch -= dt;
        if (nextLaunch <= 0) {
          rockets.push({
            x: width * (0.15 + Math.random() * 0.7),
            y: height + 10,
            vy: -(6.5 + Math.random() * 3.5) * 60,
            targetY: height * (0.15 + Math.random() * 0.4),
            color: PALETTE[Math.floor(Math.random() * PALETTE.length)]!,
          });
          nextLaunch = (35 + Math.floor(Math.random() * 55)) / 60;
        }

        for (let i = rockets.length - 1; i >= 0; i--) {
          const r = rockets[i]!;
          advanceRocket(r, dt);
          ctx.fillStyle = r.color;
          ctx.fillRect(r.x - 1, r.y - 3, 2, 6);
          if (r.y <= r.targetY || r.vy > -ROCKET_BURST_VY_PX_PER_S) {
            burst(r.x, r.y, r.color);
            rockets.splice(i, 1);
          }
        }

        for (let i = sparks.length - 1; i >= 0; i--) {
          const s = sparks[i]!;
          advanceSpark(s, dt);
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
      });
    }

    return () => {
      stop();
      reducedMotion.removeEventListener('change', onMotionChange);
      window.removeEventListener('resize', resize);
    };
  }, [siteEnabled, userEnabled, effect]);

  if (!siteEnabled || !userEnabled || effect === null) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-seasonal-effect={effect}
      className="pointer-events-none fixed inset-0 z-50"
    />
  );
}
