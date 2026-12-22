import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOCALES } from './routing';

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

function placeholders(raw: string): string[] {
  return [...raw.matchAll(/(?<!\$)\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]!).sort();
}

describe('message catalogs', () => {
  it('all locales have identical keys, non-empty strings, and matching placeholders', () => {
    expect(LOCALES).toEqual(['en', 'da', 'de', 'es', 'it', 'fr', 'sv', 'no']);
    const en = flatten(load('en'));
    const enKeys = Object.keys(en).sort();
    for (const locale of LOCALES) {
      const catalog = flatten(load(locale));
      expect(Object.keys(catalog).sort(), `keys for ${locale}`).toEqual(enKeys);
      for (const [key, value] of Object.entries(catalog)) {
        expect(value, `${locale}.${key}`).not.toBe('""');
        expect(value.length, `${locale}.${key}`).toBeGreaterThan(2);
        if (locale !== 'en') {
          expect(placeholders(value), `placeholders for ${locale}.${key}`).toEqual(
            placeholders(en[key]!),
          );
        }
      }
    }
  });

  it('every literal t(...) call in single-namespace components resolves in en.json', async () => {
    const { readdirSync, statSync } = await import('node:fs');
    const path = await import('node:path');
    const en = flatten(load('en'));
    const root = path.resolve(new URL('../../src', import.meta.url).pathname);

    function walk(dir: string): string[] {
      const files: string[] = [];
      for (const entry of readdirSync(dir)) {
        const full = path.join(dir, entry);
        if (statSync(full).isDirectory()) files.push(...walk(full));
        else if (/\.(ts|tsx)$/.test(entry) && !entry.endsWith('.test.ts') && !entry.endsWith('.test.tsx')) {
          files.push(full);
        }
      }
      return files;
    }

    const missing: string[] = [];
    for (const file of walk(root)) {
      const src = readFileSync(file, 'utf8');
      const nsMatches = [
        ...src.matchAll(/\b(?:const|let)\s+(\w+)\s*=\s*(?:await\s+)?(?:useTranslations|getTranslations)\(\s*(?:\{\s*locale\s*,\s*namespace:\s*)?'([^']+)'/g),
      ];
      const byVar = new Map<string, string[]>();
      for (const [, varName, ns] of nsMatches) {
        const list = byVar.get(varName) ?? [];
        if (!list.includes(ns)) list.push(ns);
        byVar.set(varName, list);
      }
      for (const [varName, namespaces] of byVar) {
        const callRe = new RegExp(`\\b${varName}\\(\\s*'([a-zA-Z0-9_.]+)'`, 'g');
        for (const [, key] of src.matchAll(callRe)) {
          if (!namespaces.some((ns) => `${ns}.${key}` in en)) {
            missing.push(`${path.relative(root, file)}: ${namespaces.join('|')}.${key}`);
          }
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
