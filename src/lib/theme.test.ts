import { describe, expect, it } from 'vitest';
import { parseThemeCookie, resolveMode, serializeThemeCookie } from './theme';

describe('theme', () => {
  it('resolves system mode from prefers-color-scheme', () => {
    expect(resolveMode('system', true)).toBe('dark');
    expect(resolveMode('system', false)).toBe('light');
    expect(resolveMode('light', true)).toBe('light');
    expect(resolveMode('dark', false)).toBe('dark');
  });

  it('parses missing or garbage cookies back to defaults', () => {
    expect(parseThemeCookie(undefined)).toEqual({ theme: 'fjord', mode: 'system' });
    expect(parseThemeCookie('nonsense')).toEqual({ theme: 'fjord', mode: 'system' });
    expect(parseThemeCookie('{"theme":"nope","mode":"dark"}')).toEqual({
      theme: 'fjord',
      mode: 'dark',
    });
  });

  it('round-trips a serialized cookie', () => {
    const value = serializeThemeCookie({ theme: 'ravn', mode: 'light' });
    expect(parseThemeCookie(value)).toEqual({ theme: 'ravn', mode: 'light' });
  });
});
