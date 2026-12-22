import { describe, expect, it } from 'vitest';
import { isUserBanned } from './ban';

describe('isUserBanned', () => {
  const now = new Date('2026-12-22T12:00:00Z');

  it('returns false when banned is null or false', () => {
    expect(isUserBanned({ banned: null, banExpires: null }, now)).toBe(false);
    expect(isUserBanned({ banned: false, banExpires: null }, now)).toBe(false);
  });

  it('returns true when banned without expiry or with future expiry', () => {
    expect(isUserBanned({ banned: true, banExpires: null }, now)).toBe(true);
    expect(isUserBanned({ banned: true, banExpires: new Date('2026-12-23T00:00:00Z') }, now)).toBe(true);
  });

  it('returns false when banExpires is in the past or equal to now', () => {
    expect(isUserBanned({ banned: true, banExpires: new Date('2026-12-22T11:59:59Z') }, now)).toBe(false);
    expect(isUserBanned({ banned: true, banExpires: now }, now)).toBe(false);
  });
});
