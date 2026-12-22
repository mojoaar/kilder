import { describe, expect, it } from 'vitest';
import { parseColumns, parseWidth } from './layout';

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
