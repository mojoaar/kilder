import { sql } from 'drizzle-orm';
import { db } from '../db';

export const RATE_LIMIT = 60;
export const WINDOW_MS = 60_000;

export const LIMITS = {
  api: { limit: RATE_LIMIT, windowMs: WINDOW_MS },
  invalidToken: { limit: 30, windowMs: WINDOW_MS },
  auth: { limit: 20, windowMs: 5 * 60_000 },
  signup: { limit: 10, windowMs: 10 * 60_000 },
} as const;

export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
};

type Policy = { limit?: number; windowMs?: number };

/** Fixed-window limiter stored in Postgres so it survives restarts and works across replicas. */
export async function checkRateLimit(
  key: string,
  opts: Policy = {},
  now: Date = new Date(),
): Promise<RateLimitResult> {
  const limit = opts.limit ?? RATE_LIMIT;
  const windowMs = opts.windowMs ?? WINDOW_MS;
  const nowIso = now.toISOString();
  const nextReset = new Date(now.getTime() + windowMs).toISOString();
  const rows = (await db.execute(sql`
    insert into rate_limits (key, count, reset_at)
    values (${key}, 1, ${nextReset}::timestamptz)
    on conflict (key) do update set
      count = case when rate_limits.reset_at <= ${nowIso}::timestamptz then 1 else rate_limits.count + 1 end,
      reset_at = case when rate_limits.reset_at <= ${nowIso}::timestamptz then excluded.reset_at else rate_limits.reset_at end
    returning count, reset_at
  `)) as unknown as { count: number; reset_at: Date | string }[];
  const row = rows[0]!;
  const count = Number(row.count);
  const resetAt = new Date(row.reset_at).getTime();
  return { allowed: count <= limit, limit, remaining: Math.max(0, limit - count), resetAt };
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(Math.ceil(result.resetAt / 1000)),
  };
}

export async function resetRateLimits(): Promise<void> {
  await db.execute(sql`truncate rate_limits`);
}

export async function pruneRateLimits(now: Date = new Date()): Promise<void> {
  const cutoff = new Date(now.getTime() - 86_400_000).toISOString();
  await db.execute(sql`delete from rate_limits where reset_at < ${cutoff}::timestamptz`);
}
