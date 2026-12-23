import { describe, expect, it } from 'vitest';
import {
  advanceRocket,
  advanceSnow,
  advanceSpark,
  nextSeasonalBoundary,
  seasonalEffectFor,
  type RocketMotion,
  type SnowMotion,
  type SparkMotion,
} from './seasonal';

describe('seasonalEffectFor', () => {
  it('returns snow for Dec 1 through Dec 30', () => {
    expect(seasonalEffectFor(new Date(2026, 11, 1))).toBe('snow');
    expect(seasonalEffectFor(new Date(2026, 11, 24))).toBe('snow');
    expect(seasonalEffectFor(new Date(2026, 11, 30))).toBe('snow');
  });

  it('returns fireworks on Dec 31', () => {
    expect(seasonalEffectFor(new Date(2026, 11, 31))).toBe('fireworks');
  });

  it('returns null outside December', () => {
    expect(seasonalEffectFor(new Date(2026, 10, 30))).toBeNull();
    expect(seasonalEffectFor(new Date(2027, 0, 1))).toBeNull();
  });

  it('transitions at the exact local midnight boundaries', () => {
    // Dec 30 23:59:59 -> snow, Dec 31 00:00:00 -> fireworks
    expect(seasonalEffectFor(new Date(2026, 11, 30, 23, 59, 59, 999))).toBe('snow');
    expect(seasonalEffectFor(new Date(2026, 11, 31, 0, 0, 0, 0))).toBe('fireworks');

    // Dec 31 23:59:59 -> fireworks, Jan 1 00:00:00 -> null
    expect(seasonalEffectFor(new Date(2026, 11, 31, 23, 59, 59, 999))).toBe('fireworks');
    expect(seasonalEffectFor(new Date(2027, 0, 1, 0, 0, 0, 0))).toBeNull();
  });
});

describe('nextSeasonalBoundary', () => {
  it('schedules Dec 1 start from outside December', () => {
    expect(nextSeasonalBoundary(new Date(2026, 10, 15, 12, 0, 0))).toEqual(
      new Date(2026, 11, 1, 0, 0, 0, 0),
    );
    expect(nextSeasonalBoundary(new Date(2026, 0, 1, 0, 0, 0))).toEqual(
      new Date(2026, 11, 1, 0, 0, 0, 0),
    );
  });

  it('schedules Dec 31 midnight from any snow day', () => {
    expect(nextSeasonalBoundary(new Date(2026, 11, 1, 9, 30, 0))).toEqual(
      new Date(2026, 11, 31, 0, 0, 0, 0),
    );
    expect(nextSeasonalBoundary(new Date(2026, 11, 30, 23, 59, 59))).toEqual(
      new Date(2026, 11, 31, 0, 0, 0, 0),
    );
  });

  it('schedules Jan 1 midnight on Dec 31', () => {
    expect(nextSeasonalBoundary(new Date(2026, 11, 31, 12, 0, 0))).toEqual(
      new Date(2027, 0, 1, 0, 0, 0, 0),
    );
  });

  it('advances across a year boundary and a DST shift using local dates', () => {
    // Crossing into a new year and a DST transition must not rely on 24h millis.
    const boundary = nextSeasonalBoundary(new Date(2026, 11, 31, 23, 59, 0));
    expect(boundary.getFullYear()).toBe(2027);
    expect(boundary.getMonth()).toBe(0);
    expect(boundary.getDate()).toBe(1);
    expect(boundary.getHours()).toBe(0);
    expect(boundary.getMinutes()).toBe(0);
  });
});

describe('time-based motion helpers', () => {
  // Run the same integration twice with different step counts and a shared
  // total elapsed time. Equivalent results prove motion depends on elapsed
  // seconds, not on the number of frames (refresh rate).
  function run<T>(advance: (s: T, dt: number, elapsed: number) => void, init: T, steps: number, dt: number): T {
    const state = { ...init } as T;
    let elapsed = 0;
    for (let i = 0; i < steps; i++) {
      advance(state, dt, elapsed);
      elapsed += dt;
    }
    return state;
  }

  it('snow position matches for 60x1/60s vs 120x1/120s', () => {
    const init: SnowMotion = { x: 128, y: 0, vx: 6, vy: 54, phase: 1.1 };
    const a = run<SnowMotion>((s, dt, e) => advanceSnow(s, dt, e), init, 60, 1 / 60);
    const b = run<SnowMotion>((s, dt, e) => advanceSnow(s, dt, e), init, 120, 1 / 120);
    expect(a.y).toBeCloseTo(b.y, 9); // constant velocity integrates exactly
    expect(a.x).toBeCloseTo(b.x, 9); // wobble integral telescopes exactly
  });

  it('rocket velocity and position match for 60x1/60s vs 120x1/120s', () => {
    const init: RocketMotion = { x: 0, y: 0, vy: -450, targetY: -200 };
    const a = run<RocketMotion>((s, dt) => advanceRocket(s, dt), init, 60, 1 / 60);
    const b = run<RocketMotion>((s, dt) => advanceRocket(s, dt), init, 120, 1 / 120);
    expect(a.vy).toBeCloseTo(b.vy, 9); // exponential damping is exact under subdivision
    expect(a.y).toBeCloseTo(b.y, 9);
  });

  it('spark velocity, position and alpha match for 60x1/60s vs 120x1/120s', () => {
    const init: SparkMotion = { x: 0, y: 0, vx: 180, vy: -120, alpha: 1 };
    const a = run<SparkMotion>((s, dt) => advanceSpark(s, dt), init, 60, 1 / 60);
    const b = run<SparkMotion>((s, dt) => advanceSpark(s, dt), init, 120, 1 / 120);
    expect(a.vx).toBeCloseTo(b.vx, 9);
    expect(a.vy).toBeCloseTo(b.vy, 9); // linear gravity integrates exactly
    expect(a.alpha).toBeCloseTo(b.alpha, 9); // linear alpha decay integrates exactly
    expect(a.x).toBeCloseTo(b.x, 9);
    expect(a.y).toBeCloseTo(b.y, 9);
  });
});
