import { describe, expect, it } from 'vitest';
import { isSourceStale } from './health';

const now = new Date('2026-12-21T12:00:00Z');
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);

describe('isSourceStale', () => {
  it('is not stale within 3x the interval', () => {
    expect(isSourceStale({ lastOkAt: minutesAgo(29), createdAt: minutesAgo(1000) }, 10, now)).toBe(false);
  });
  it('is stale after 3x the interval without an ok run', () => {
    expect(isSourceStale({ lastOkAt: minutesAgo(31), createdAt: minutesAgo(1000) }, 10, now)).toBe(true);
  });
  it('gives a new source without runs 3x the interval to succeed', () => {
    expect(isSourceStale({ lastOkAt: null, createdAt: minutesAgo(20) }, 10, now)).toBe(false);
    expect(isSourceStale({ lastOkAt: null, createdAt: minutesAgo(40) }, 10, now)).toBe(true);
  });
});
