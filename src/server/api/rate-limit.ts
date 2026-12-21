export const RATE_LIMIT = 60;
export const WINDOW_MS = 60_000;

export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
};

type Window = { count: number; resetAt: number };
const windows = new Map<string, Window>();

/** Fixed-window in-memory limiter; adequate for the single-instance deployment. */
export function checkRateLimit(key: string, now: number = Date.now()): RateLimitResult {
  if (windows.size > 5000) {
    for (const [k, w] of windows) if (now >= w.resetAt) windows.delete(k);
  }
  let window = windows.get(key);
  if (!window || now >= window.resetAt) {
    window = { count: 0, resetAt: now + WINDOW_MS };
    windows.set(key, window);
  }
  if (window.count >= RATE_LIMIT) {
    return { allowed: false, limit: RATE_LIMIT, remaining: 0, resetAt: window.resetAt };
  }
  window.count += 1;
  return {
    allowed: true,
    limit: RATE_LIMIT,
    remaining: RATE_LIMIT - window.count,
    resetAt: window.resetAt,
  };
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(Math.ceil(result.resetAt / 1000)),
  };
}

export function resetRateLimits(): void {
  windows.clear();
}
