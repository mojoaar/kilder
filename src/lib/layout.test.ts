import { describe, expect, it } from 'vitest';
import { parseColumns } from './layout';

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
