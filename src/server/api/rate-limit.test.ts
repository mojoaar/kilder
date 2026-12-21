import { describe, expect, it } from 'vitest';
import { RATE_LIMIT, checkRateLimit, rateLimitHeaders, resetRateLimits } from './rate-limit';

describe('checkRateLimit', () => {
  it('allows 60 calls and denies the 61st in the same window', () => {
    resetRateLimits();
    const now = 1_000_000;
    for (let i = 0; i < RATE_LIMIT; i++) {
      const result = checkRateLimit('token-a', now);
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(RATE_LIMIT - i - 1);
    }
    const denied = checkRateLimit('token-a', now + 1000);
    expect(denied.allowed).toBe(false);
    expect(denied.remaining).toBe(0);
    expect(denied.resetAt).toBe(now + 60_000);
  });

  it('resets after the window and isolates keys', () => {
    resetRateLimits();
    const now = 2_000_000;
    for (let i = 0; i < RATE_LIMIT; i++) checkRateLimit('token-a', now);
    expect(checkRateLimit('token-a', now + 59_999).allowed).toBe(false);
    expect(checkRateLimit('token-b', now).allowed).toBe(true);
    expect(checkRateLimit('token-a', now + 60_000).allowed).toBe(true);
  });

  it('formats rate limit headers with a unix reset time', () => {
    resetRateLimits();
    const result = checkRateLimit('token-a', 1_000_000);
    expect(rateLimitHeaders(result)).toEqual({
      'X-RateLimit-Limit': '60',
      'X-RateLimit-Remaining': '59',
      'X-RateLimit-Reset': '1060',
    });
  });
});
