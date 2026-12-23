import { describe, expect, it } from 'vitest';
import { seasonalEffectFor } from './seasonal';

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
});
