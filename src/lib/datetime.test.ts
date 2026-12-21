import { describe, expect, it } from 'vitest';
import { formatDateTime, toIsoDate } from './datetime';

describe('datetime', () => {
  it('formats dates as ISO day plus 24-hour local clock', () => {
    expect(formatDateTime(new Date(2026, 11, 21, 23, 5, 59))).toBe('2026-12-21 23:05');
    expect(formatDateTime(new Date(2026, 0, 2, 0, 7, 0))).toBe('2026-01-02 00:07');
  });

  it('returns full ISO timestamps and handles invalid input', () => {
    expect(toIsoDate(new Date('2026-12-21T14:05:00Z'))).toBe('2026-12-21T14:05:00.000Z');
    expect(formatDateTime('nonsense')).toBe('');
    expect(toIsoDate('nonsense')).toBe('');
  });
});
