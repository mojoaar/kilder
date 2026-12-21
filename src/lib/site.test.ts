import { describe, expect, it } from 'vitest';
import { siteSlug } from './site';

describe('siteSlug', () => {
  it('slugifies the site name for the header brand', () => {
    expect(siteSlug('Kilder')).toBe('kilder');
    expect(siteSlug('Kilder Nyheder!')).toBe('kilder-nyheder');
    expect(siteSlug('  ')).toBe('kilder');
  });
});
