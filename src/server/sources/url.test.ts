import { describe, expect, it } from 'vitest';
import { canonicalizeUrl } from './url';

describe('canonicalizeUrl', () => {
  it('strips tracking params, hash and trailing slash', () => {
    expect(
      canonicalizeUrl('https://WWW.DR.dk/nyheder/artikel/?utm_source=x&fbclid=1&id=7#top'),
    ).toBe('https://www.dr.dk/nyheder/artikel?id=7');
  });

  it('sorts remaining params so variants match', () => {
    const a = canonicalizeUrl('https://example.com/a?b=2&a=1');
    const b = canonicalizeUrl('https://example.com/a?a=1&b=2&utm_medium=mail');
    expect(a).toBe(b);
    expect(a).toBe('https://example.com/a?a=1&b=2');
  });

  it('keeps the root slash', () => {
    expect(canonicalizeUrl('https://example.com/')).toBe('https://example.com/');
  });

  it('normalizes Computerworld article slugs to the stable article id', () => {
    expect(
      canonicalizeUrl('https://www.computerworld.dk/art/298264/oracle-typo-slug?utm_source=RSS'),
    ).toBe('https://www.computerworld.dk/art/298264');
    expect(canonicalizeUrl('http://computerworld.dk/art/298264/another-slug')).toBe(
      'https://www.computerworld.dk/art/298264',
    );
  });

  it('throws on garbage', () => {
    expect(() => canonicalizeUrl('not a url')).toThrow();
  });
});
