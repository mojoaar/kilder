import { describe, expect, it } from 'vitest';
import { normalizeTag, parseTags } from './tags';

describe('tags', () => {
  it('parses comma-separated tags into clean unique lowercase tags', () => {
    expect(parseTags(' Europe, #Denmark , europe, World News ')).toEqual(['europe', 'denmark', 'world-news']);
  });

  it('drops empty entries and caps at eight tags', () => {
    expect(parseTags(',, ,')).toEqual([]);
    expect(parseTags('a,b,c,d,e,f,g,h,i,j')).toHaveLength(8);
  });

  it('normalizes a single filter tag', () => {
    expect(normalizeTag('  Europe ')).toBe('europe');
    expect(normalizeTag('a,b')).toBeNull();
  });
});
