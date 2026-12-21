import type { Metadata } from 'next';
import { routing } from '@/i18n/routing';

/** Canonical and hreflang alternates for a public locale-prefixed path (e.g. '/docs'). */
export function publicAlternates(locale: string, path: string): Metadata['alternates'] {
  const suffix = path === '/' ? '' : path;
  const languages: Record<string, string> = {};
  for (const item of routing.locales) {
    languages[item] = item === routing.defaultLocale ? suffix || '/' : `/${item}${suffix}`;
  }
  return {
    canonical: languages[locale] ?? languages[routing.defaultLocale],
    languages,
  };
}
