import type { Locale } from './routing';

type Catalog = Record<string, unknown>;

/** Loads a message catalog for non-React callers (emails, feeds, tests). */
export async function getMessages(locale: Locale): Promise<Catalog> {
  return (await import(`../../messages/${locale}.json`)).default as Catalog;
}

function lookup(catalog: Catalog, key: string): string | undefined {
  let current: unknown = catalog;
  for (const part of key.split('.')) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as Catalog)[part];
  }
  return typeof current === 'string' ? current : undefined;
}

/** Looks up a dotted key and interpolates `{name}` placeholders; falls back to English, then the key. */
export async function translate(
  locale: Locale,
  key: string,
  vars: Record<string, string> = {},
): Promise<string> {
  const catalog = await getMessages(locale);
  const raw = lookup(catalog, key) ?? (locale === 'en' ? undefined : lookup(await getMessages('en'), key)) ?? key;
  return raw.replace(/\{(\w+)\}/g, (match, name: string) => vars[name] ?? match);
}
