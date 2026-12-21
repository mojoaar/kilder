import { describe, expect, it } from 'vitest';
import { brand } from './brand';

describe('brand', () => {
  it('defaults to Kilder', () => {
    expect(brand.name).toBe('Kilder');
    expect(brand.slug).toBe('kilder');
  });
});
