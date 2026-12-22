import { describe, expect, it } from 'vitest';
import { parseColumns, parseWidth, viewQuery } from './layout';

describe('layout columns', () => {
  it('parses list, numeric strings and numbers', () => {
    expect(parseColumns('list')).toBe(1);
    expect(parseColumns('1')).toBe(1);
    expect(parseColumns('2')).toBe(2);
    expect(parseColumns(3)).toBe(3);
    expect(parseColumns('4')).toBe(4);
  });

  it('falls back for missing or unknown values', () => {
    expect(parseColumns(undefined)).toBe(2);
    expect(parseColumns('nope')).toBe(2);
    expect(parseColumns('nope', 4)).toBe(4);
  });
});

describe('parseWidth', () => {
  it('accepts narrow/medium/wide and maps legacy current to narrow', () => {
    expect(parseWidth('narrow')).toBe('narrow');
    expect(parseWidth('current')).toBe('narrow');
    expect(parseWidth('medium')).toBe('medium');
    expect(parseWidth('wide')).toBe('wide');
    expect(parseWidth(null, 'medium')).toBe('medium');
    expect(parseWidth('nonsense', 'wide')).toBe('wide');
  });
});

describe('viewQuery', () => {
  it('omits sort=desc when browsing without a search query', () => {
    expect(viewQuery(undefined, 'desc', 2)).toEqual({ cols: '2' });
    expect(viewQuery('dr', 'asc', 3, 'dk')).toEqual({
      source: 'dr',
      tag: 'dk',
      sort: 'asc',
      cols: '3',
    });
  });

  it('preserves explicit sort=desc during search so Newest overrides default relevance', () => {
    expect(viewQuery(undefined, 'desc', 2, undefined, 'climate')).toEqual({
      q: 'climate',
      sort: 'desc',
      cols: '2',
    });
    expect(viewQuery(undefined, 'asc', 2, undefined, 'climate')).toEqual({
      q: 'climate',
      sort: 'asc',
      cols: '2',
    });
    expect(viewQuery(undefined, 'relevance', 2, undefined, 'climate')).toEqual({
      q: 'climate',
      cols: '2',
    });
  });
});

