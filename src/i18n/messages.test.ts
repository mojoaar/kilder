import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Catalog = Record<string, unknown>;

function flatten(obj: Catalog, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(out, flatten(value as Catalog, path));
    } else {
      out[path] = JSON.stringify(value);
    }
  }
  return out;
}

const load = (locale: string): Catalog =>
  JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), 'utf8'));

describe('message catalogs', () => {
  it('en and da have identical keys with no empty strings', () => {
    const en = flatten(load('en'));
    const da = flatten(load('da'));
    expect(Object.keys(en).sort()).toEqual(Object.keys(da).sort());
    for (const [key, value] of [...Object.entries(en), ...Object.entries(da)]) {
      expect(value, key).not.toBe('""');
      expect(value.length, key).toBeGreaterThan(2);
    }
  });
});
