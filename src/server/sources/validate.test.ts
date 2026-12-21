import { describe, expect, it } from 'vitest';
import { ScrapeError } from './fetch';
import { validateItems } from './validate';

describe('validateItems', () => {
  it('strips tags and decodes entities in titles and teasers', () => {
    const [item] = validateItems(
      [{ title: '<b>Hello</b> &amp; world', url: '/news/1', teaser: '<i>Teaser</i> &lt;here&gt;' }],
      'https://www.dr.dk/nyheder',
    );
    expect(item.title).toBe('Hello & world');
    expect(item.teaser).toBe('Teaser <here>');
    expect(item.url).toBe('https://www.dr.dk/news/1');
  });

  it('removes script and style content', () => {
    const [item] = validateItems(
      [{ title: '<script>alert(1)</script>Real headline', url: 'https://example.com/a' }],
      'https://example.com',
    );
    expect(item.title).toBe('Real headline');
  });

  it('caps title and teaser length', () => {
    const [item] = validateItems(
      [{ title: 'T'.repeat(400), url: 'https://example.com/a', teaser: 'x'.repeat(900) }],
      'https://example.com',
    );
    expect(item.title.length).toBe(300);
    expect(item.teaser?.length).toBe(500);
  });

  it('throws empty on zero items', () => {
    expect(() => validateItems([], 'https://example.com')).toThrow(ScrapeError);
    try {
      validateItems([], 'https://example.com');
    } catch (error) {
      expect((error as ScrapeError).code).toBe('empty');
    }
  });

  it('throws invalid on a missing title or non-http url', () => {
    expect(() =>
      validateItems([{ title: '   ', url: 'https://example.com/a' }], 'https://example.com'),
    ).toThrow(/title/i);
    expect(() =>
      validateItems([{ title: 'Valid headline', url: 'javascript:alert(1)' }], 'https://example.com'),
    ).toThrow(/url/i);
  });

  it('parses published dates and drops invalid ones', () => {
    const [a, b] = validateItems(
      [
        { title: 'First headline', url: 'https://example.com/1', publishedAt: '2026-12-20T10:00:00Z' },
        { title: 'Second headline', url: 'https://example.com/2', publishedAt: 'nope' },
      ],
      'https://example.com',
    );
    expect(a.publishedAt).toBeInstanceOf(Date);
    expect(b.publishedAt).toBeNull();
  });
});
