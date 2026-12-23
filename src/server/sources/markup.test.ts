import * as cheerio from 'cheerio';
import { describe, expect, it } from 'vitest';
import {
  assertSafeMarkup,
  MarkupTooComplexError,
  MAX_DOM_DEPTH,
  MAX_DOM_ELEMENTS,
  MAX_ELEMENT_CHILDREN,
} from './markup';

function rootOf(html: string) {
  return cheerio.load(html, { xmlMode: true })._root;
}

describe('assertSafeMarkup', () => {
  it('accepts a normal document within all bounds', () => {
    expect(() =>
      assertSafeMarkup(rootOf('<rss><channel><item><title>Hello</title></item></channel></rss>')),
    ).not.toThrow();
  });

  it('accepts a document exactly at the depth limit', () => {
    const atLimit = '<a>'.repeat(MAX_DOM_DEPTH) + '</a>'.repeat(MAX_DOM_DEPTH);
    expect(() => assertSafeMarkup(rootOf(atLimit))).not.toThrow();
  });

  it('rejects depth one over the limit with a bounded error, not a stack overflow', () => {
    const over = '<a>'.repeat(MAX_DOM_DEPTH + 1) + '</a>'.repeat(MAX_DOM_DEPTH + 1);
    try {
      assertSafeMarkup(rootOf(over));
      throw new Error('expected MarkupTooComplexError');
    } catch (error) {
      expect(error).toBeInstanceOf(MarkupTooComplexError);
      expect((error as MarkupTooComplexError).code).toBe('depth');
    }
  });

  it('accepts a document exactly at the element-count limit', () => {
    const atLimit = '<e/>'.repeat(MAX_DOM_ELEMENTS);
    expect(() => assertSafeMarkup(rootOf(atLimit))).not.toThrow();
  });

  it('rejects element count one over the limit with a bounded error', () => {
    const over = '<e/>'.repeat(MAX_DOM_ELEMENTS + 1);
    try {
      assertSafeMarkup(rootOf(over));
      throw new Error('expected MarkupTooComplexError');
    } catch (error) {
      expect(error).toBeInstanceOf(MarkupTooComplexError);
      expect((error as MarkupTooComplexError).code).toBe('elements');
    }
  });

  it('accepts an element exactly at the child-count limit', () => {
    const atLimit = `<g>${'<e/>'.repeat(MAX_ELEMENT_CHILDREN)}</g>`;
    expect(() => assertSafeMarkup(rootOf(atLimit))).not.toThrow();
  });

  it('rejects child count one over the limit with a bounded error', () => {
    const over = `<g>${'<e/>'.repeat(MAX_ELEMENT_CHILDREN + 1)}</g>`;
    try {
      assertSafeMarkup(rootOf(over));
      throw new Error('expected MarkupTooComplexError');
    } catch (error) {
      expect(error).toBeInstanceOf(MarkupTooComplexError);
      expect((error as MarkupTooComplexError).code).toBe('children');
    }
  });

  it('rejects very deep nesting (4800+) iteratively without a RangeError', () => {
    const depth = 4800;
    const deep = '<a>'.repeat(depth) + '</a>'.repeat(depth);
    expect(() => assertSafeMarkup(rootOf(deep))).toThrowError(MarkupTooComplexError);
  });

  it('rejects a wide item with children over the limit before any selector runs', () => {
    const wide = `<item>${'<media:content url="https://x.example/i.jpg"/>'.repeat(MAX_ELEMENT_CHILDREN + 1)}</item>`;
    try {
      assertSafeMarkup(rootOf(wide));
      throw new Error('expected MarkupTooComplexError');
    } catch (error) {
      expect(error).toBeInstanceOf(MarkupTooComplexError);
      expect((error as MarkupTooComplexError).code).toBe('children');
    }
  });
});
