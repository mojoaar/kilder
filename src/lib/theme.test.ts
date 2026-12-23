import { describe, expect, it } from 'vitest';
import {
  chooseInitialAppearance,
  parseBootstrapInput,
  parseThemeCookie,
  resolveMode,
  serializeThemeCookie,
} from './theme';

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

  it('chooses cookie, then saved profile preference, then site default', () => {
    const cookie = serializeThemeCookie({ theme: 'ravn', mode: 'dark' });
    expect(
      chooseInitialAppearance({
        cookie,
        preferred: { theme: 'nordlys', mode: 'light' },
        siteDefaultTheme: 'skumring',
      }),
    ).toEqual({ theme: 'ravn', mode: 'dark' });
    expect(
      chooseInitialAppearance({
        cookie: undefined,
        preferred: { theme: 'nordlys', mode: 'light' },
        siteDefaultTheme: 'skumring',
      }),
    ).toEqual({ theme: 'nordlys', mode: 'light' });
    expect(
      chooseInitialAppearance({
        cookie: undefined,
        preferred: { theme: 'nope', mode: 'nope' },
        siteDefaultTheme: 'skumring',
      }),
    ).toEqual({ theme: 'skumring', mode: 'system' });
    expect(
      chooseInitialAppearance({ cookie: undefined, preferred: null, siteDefaultTheme: 'bogus' }),
    ).toEqual({ theme: 'fjord', mode: 'system' });
  });
});

describe('parseBootstrapInput', () => {
  it('produces no override for missing, non-object, or empty input', () => {
    expect(parseBootstrapInput(null)).toEqual({});
    expect(parseBootstrapInput(undefined)).toEqual({});
    expect(parseBootstrapInput('ravn')).toEqual({});
    expect(parseBootstrapInput(42)).toEqual({});
    expect(parseBootstrapInput({})).toEqual({});
  });

  it('applies a valid theme-only choice without inventing a mode', () => {
    expect(parseBootstrapInput({ theme: 'ravn' })).toEqual({ theme: 'ravn' });
  });

  it('applies a valid mode-only choice without inventing a theme', () => {
    expect(parseBootstrapInput({ mode: 'light' })).toEqual({ mode: 'light' });
  });

  it('ignores invalid fields instead of replacing them with defaults', () => {
    expect(parseBootstrapInput({ theme: 'nope', mode: 'dark' })).toEqual({ mode: 'dark' });
    expect(parseBootstrapInput({ theme: 'ravn', mode: 'nope' })).toEqual({ theme: 'ravn' });
    expect(parseBootstrapInput({ theme: 'nope', mode: 'nope' })).toEqual({});
  });

  it('applies both fields when both are valid', () => {
    expect(parseBootstrapInput({ theme: 'ravn', mode: 'light' })).toEqual({
      theme: 'ravn',
      mode: 'light',
    });
  });
});
