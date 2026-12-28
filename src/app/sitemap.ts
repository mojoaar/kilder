import type { MetadataRoute } from 'next';

export const dynamic = 'force-dynamic';
import { routing } from '@/i18n/routing';
import { absoluteUrl } from '@/lib/seo';

const PAGES: { path: string; priority: number }[] = [
  { path: '/', priority: 1 },
  { path: '/privacy', priority: 0.3 },
  { path: '/docs', priority: 0.7 },
  { path: '/docs/api', priority: 0.6 },
  { path: '/docs/mcp', priority: 0.6 },
  { path: '/docs/feeds', priority: 0.6 },
  { path: '/docs/self-hosting', priority: 0.6 },
  { path: '/docs/adapters', priority: 0.5 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const entries: MetadataRoute.Sitemap = [];
  for (const page of PAGES) {
    const languages: Record<string, string> = {};
    for (const locale of routing.locales) {
      languages[locale] = absoluteUrl(locale, page.path);
    }
    for (const locale of routing.locales) {
      entries.push({
        url: absoluteUrl(locale, page.path),
        changeFrequency: 'weekly',
        priority: page.priority,
        alternates: { languages },
      });
    }
  }
  return entries;
}
