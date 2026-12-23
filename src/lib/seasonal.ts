export type SeasonalEffect = 'snow' | 'fireworks' | null;

export function seasonalEffectFor(date = new Date()): SeasonalEffect {
  if (date.getMonth() !== 11) return null;
  return date.getDate() === 31 ? 'fireworks' : 'snow';
}

/**
 * Next local date boundary at which `seasonalEffectFor` changes value.
 * Built from local `Date` fields so DST shifts are handled by the runtime,
 * never by adding a fixed 24h millisecond offset.
 *   - Jan 1 .. Nov 30  -> next Dec 1 00:00 (season starts)
 *   - Dec 1 .. Dec 30  -> next Dec 31 00:00 (snow -> fireworks)
 *   - Dec 31           -> next Jan 1 00:00 (season ends)
 */
export function nextSeasonalBoundary(from = new Date()): Date {
  const year = from.getFullYear();
  if (from.getMonth() !== 11) return new Date(year, 11, 1, 0, 0, 0, 0);
  if (from.getDate() === 31) return new Date(year + 1, 0, 1, 0, 0, 0, 0);
  return new Date(year, 11, 31, 0, 0, 0, 0);
}

// ---------------------------------------------------------------------------
// Time-based motion helpers. Every coefficient is expressed per second so a
// step advances motion by `dt` seconds regardless of the display refresh rate.
// The reference frame is 1/60s, matching the original 60fps feel.
// ---------------------------------------------------------------------------

// Snow: original per-frame vy 0.45..1.45 and vx ±0.175, wobble amplitude 0.3
// px/frame at 0.015 rad/frame -> per-second units below.
export const SNOW_WOBBLE_RAD_PER_S = 0.015 * 60; // 0.9 rad/s
export const SNOW_WOBBLE_PX_PER_S = 0.3 * 60; // 18 px/s horizontal amplitude

// Fireworks: gravity 0.045 px/frame^2, damping 0.985/frame, alpha decay
// 0.015/frame -> per-second units below.
export const SPARK_GRAVITY_PX_PER_S2 = 0.045 * 60 * 60; // 162 px/s^2
export const SPARK_ALPHA_DECAY_PER_S = 0.015 * 60; // 0.9 /s
const DAMPING_RATE_PER_S = -60 * Math.log(0.985); // 0.985 per frame -> per-second decay

/**
 * Each step advances motion by exactly `dt` seconds. Positions use the
 * closed-form integral over the step (not first-order Euler), so a particle
 * reaches the same place after 60 steps of 1/60s as after 120 steps of
 * 1/120s — motion depends on elapsed time, never on the refresh rate.
 */

export type SnowMotion = {
  x: number;
  y: number;
  vx: number; // px/s
  vy: number; // px/s
  phase: number; // rad
};

export function advanceSnow(m: SnowMotion, dt: number, elapsed: number): void {
  // `elapsed` is the absolute time at the start of this step.
  const next = elapsed + dt;
  const amp = SNOW_WOBBLE_PX_PER_S / SNOW_WOBBLE_RAD_PER_S;
  m.x += m.vx * dt + amp * (Math.cos(elapsed * SNOW_WOBBLE_RAD_PER_S + m.phase) - Math.cos(next * SNOW_WOBBLE_RAD_PER_S + m.phase));
  m.y += m.vy * dt;
}

export type RocketMotion = {
  x: number;
  y: number;
  vy: number; // px/s (negative = rising)
  targetY: number;
};

export function advanceRocket(m: RocketMotion, dt: number): void {
  const e = Math.exp(-DAMPING_RATE_PER_S * dt);
  m.y += (m.vy * (1 - e)) / DAMPING_RATE_PER_S;
  m.vy *= e;
}

export type SparkMotion = {
  x: number;
  y: number;
  vx: number; // px/s
  vy: number; // px/s
  alpha: number;
};

export function advanceSpark(m: SparkMotion, dt: number): void {
  const e = Math.exp(-DAMPING_RATE_PER_S * dt);
  m.x += (m.vx * (1 - e)) / DAMPING_RATE_PER_S;
  m.y += m.vy * dt + 0.5 * SPARK_GRAVITY_PX_PER_S2 * dt * dt;
  m.vy += SPARK_GRAVITY_PX_PER_S2 * dt;
  m.vx *= e;
  m.alpha -= SPARK_ALPHA_DECAY_PER_S * dt;
}
