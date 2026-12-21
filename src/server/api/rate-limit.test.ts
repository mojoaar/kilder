import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb } from '@/server/db';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { RATE_LIMIT, checkRateLimit, LIMITS, rateLimitHeaders, resetRateLimits } from './rate-limit';

describe('checkRateLimit', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
  });
  afterAll(async () => {
    await closeDb();
  });

  it('allows 60 calls and denies the 61st in the same window', async () => {
    const now = new Date(1_000_000);
    for (let i = 0; i < RATE_LIMIT; i++) {
      const result = await checkRateLimit('token-a', {}, now);
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(RATE_LIMIT - i - 1);
    }
    const denied = await checkRateLimit('token-a', {}, new Date(1_001_000));
    expect(denied.allowed).toBe(false);
    expect(denied.remaining).toBe(0);
    expect(denied.resetAt).toBe(1_060_000);
  });

  it('resets after the window and isolates keys', async () => {
    const now = new Date(2_000_000);
    for (let i = 0; i < RATE_LIMIT; i++) await checkRateLimit('token-a', {}, now);
    expect((await checkRateLimit('token-a', {}, new Date(2_059_999))).allowed).toBe(false);
    expect((await checkRateLimit('token-b', {}, now)).allowed).toBe(true);
    expect((await checkRateLimit('token-a', {}, new Date(2_060_000))).allowed).toBe(true);
  });

  it('supports custom policies and clears via resetRateLimits', async () => {
    const now = new Date();
    expect((await checkRateLimit('k', LIMITS.auth, now)).limit).toBe(20);
    await resetRateLimits();
    expect((await checkRateLimit('k', LIMITS.auth, now)).remaining).toBe(19);
  });

  it('formats rate limit headers with a unix reset time', async () => {
    const result = await checkRateLimit('token-a', {}, new Date(1_000_000));
    expect(rateLimitHeaders(result)).toEqual({
      'X-RateLimit-Limit': '60',
      'X-RateLimit-Remaining': '59',
      'X-RateLimit-Reset': '1060',
    });
  });
});
