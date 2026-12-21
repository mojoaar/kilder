import type { Metadata } from 'next';
import { brand } from '@/config/brand';
import { routing, toLocale } from '@/i18n/routing';
import { env } from '@/server/env';

/** Locale-prefixed path, matching next-intl's as-needed routing (en at root, da under /da). */
function localizedPath(locale: string, path: string): string {
  const suffix = path === '/' ? '' : path;
  const lang = toLocale(locale);
  return lang === routing.defaultLocale ? suffix || '/' : `/${lang}${suffix}`;
}

/** Absolute URL for a locale-prefixed path on the configured APP_URL. */
export function absoluteUrl(locale: string, path: string): string {
  return `${env.APP_URL.replace(/\/+$/, '')}${localizedPath(locale, path)}`;
}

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

export type PageMetadataInput = {
  locale: string;
  path: string;
  title: string;
  description: string;
  private?: boolean;
};

/** Shared metadata for a page: absolute canonical, hreflang alternates, Open Graph and optional noindex. */
export function buildPageMetadata({
  locale,
  path,
  title,
  description,
  private: isPrivate = false,
}: PageMetadataInput): Metadata {
  const base = env.APP_URL.replace(/\/+$/, '');
  const canonical = absoluteUrl(locale, path);
  const languages = publicAlternates(locale, path)?.languages;

  return {
    metadataBase: new URL(base),
    title,
    description,
    alternates: { canonical, languages },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: brand.name,
      type: 'website',
      locale: toLocale(locale) === 'da' ? 'da_DK' : 'en_US',
    },
    twitter: { card: 'summary_large_image', title, description },
    ...(isPrivate ? { robots: { index: false, follow: false } } : {}),
  };
}
