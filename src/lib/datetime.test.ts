import { describe, expect, it } from 'vitest';
import { formatDateTime, toIsoDate } from './datetime';

describe('datetime', () => {
  it('formats dates as ISO day plus 24-hour clock in UTC', () => {
    expect(formatDateTime(new Date('2026-12-21T23:05:59Z'))).toBe('2026-12-21 23:05');
    expect(formatDateTime('2026-01-02T00:07:00Z')).toBe('2026-01-02 00:07');
  });

  it('returns full ISO timestamps and handles invalid input', () => {
    expect(toIsoDate(new Date('2026-12-21T14:05:00Z'))).toBe('2026-12-21T14:05:00.000Z');
    expect(formatDateTime('nonsense')).toBe('');
    expect(toIsoDate('nonsense')).toBe('');
  });
});
