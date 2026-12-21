import type { MetadataRoute } from 'next';

export const dynamic = 'force-dynamic';
import { routing } from '@/i18n/routing';
import { absoluteUrl } from '@/lib/seo';

export default function robots(): MetadataRoute.Robots {
  const privatePaths = ['/admin', '/settings', '/sources'];
  const disallow = ['/api/', '/feeds/'];
  for (const path of privatePaths) {
    for (const locale of routing.locales) {
      disallow.push(locale === routing.defaultLocale ? path : `/${locale}${path}`);
    }
  }
  return {
    rules: [{ userAgent: '*', allow: '/', disallow }],
    sitemap: absoluteUrl(routing.defaultLocale, '/sitemap.xml'),
  };
}
