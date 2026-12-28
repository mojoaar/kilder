import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { buildPageMetadata } from '@/lib/seo';
import { APP_VERSION } from '@/lib/version';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'docs.overview' });
  return buildPageMetadata({ locale, path: '/docs', title: t('title'), description: t('lead') });
}

const SECTION_KEYS = [
  'how',
  'scraping',
  'data',
  'reading',
  'security',
  'admin',
  'config',
  'deploy',
  'dev',
  'troubleshooting',
] as const;

const ROUTE_KEYS = ['home', 'sources', 'settings', 'admin', 'users', 'docs', 'api', 'mcp', 'feeds', 'media', 'health', 'metrics'] as const;

const MORE_LINKS = [
  { href: '/docs/api', key: 'api' },
  { href: '/docs/mcp', key: 'mcp' },
  { href: '/docs/feeds', key: 'feeds' },
  { href: '/docs/android', key: 'android' },
  { href: '/docs/self-hosting', key: 'selfHosting' },
  { href: '/docs/adapters', key: 'adapters' },
] as const;

export default async function DocsOverviewPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('docs.overview');
  const tn = await getTranslations('docs.nav');
  return (
    <article className="space-y-10">
      <header className="space-y-3">
        <p className="k-eyebrow">{"// "}docs / v{APP_VERSION}</p>
        <h1 className="font-mono text-2xl font-bold sm:text-3xl">{t('title')}</h1>
        <p className="max-w-prose text-sm leading-relaxed text-muted">{t('lead')}</p>
        <p className="max-w-prose text-sm leading-relaxed">{t('intro')}</p>
      </header>

      <nav aria-label={t('tocTitle')} className="k-card space-y-2">
        <p className="font-mono text-xs tracking-wide text-muted uppercase">{t('tocTitle')}</p>
        <ol className="grid gap-1 text-sm sm:grid-cols-2">
          {SECTION_KEYS.map((key, index) => (
            <li key={key}>
              <a href={`#${key}`} className="text-muted hover:text-accent">
                <span className="mr-2 font-mono text-xs text-accent">{String(index + 1).padStart(2, '0')}</span>
                {t(`sections.${key}.title`)}
              </a>
            </li>
          ))}
          <li>
            <a href="#routes" className="text-muted hover:text-accent">
              <span className="mr-2 font-mono text-xs text-accent">02</span>
              {t('routesTitle')}
            </a>
          </li>
        </ol>
      </nav>

      <section id="how" className="scroll-mt-6 space-y-3">
        <h2 className="font-mono text-xl font-bold">{t('sections.how.title')}</h2>
        <p className="text-sm leading-relaxed">{t('sections.how.body')}</p>
      </section>

      <section id="routes" className="scroll-mt-6 space-y-3">
        <h2 className="font-mono text-xl font-bold">{t('routesTitle')}</h2>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="font-mono text-xs text-muted uppercase">
              <tr>
                <th className="py-2 pr-4">Route</th>
                <th className="py-2 pr-4">Access</th>
                <th className="py-2">Purpose</th>
              </tr>
            </thead>
            <tbody>
              {ROUTE_KEYS.map((key) => (
                <tr key={key} className="border-t border-border align-top">
                  <td className="py-2 pr-4 font-mono text-xs whitespace-nowrap text-accent">
                    {t(`routes.${key}.route`)}
                  </td>
                  <td className="py-2 pr-4 text-xs text-muted">{t(`routes.${key}.access`)}</td>
                  <td className="py-2 text-sm">{t(`routes.${key}.purpose`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {SECTION_KEYS.filter((key) => key !== 'how').map((key) => (
        <section key={key} id={key} className="scroll-mt-6 space-y-3">
          <h2 className="font-mono text-xl font-bold">{t(`sections.${key}.title`)}</h2>
          <p className="text-sm leading-relaxed">{t(`sections.${key}.body`)}</p>
        </section>
      ))}

      <section className="space-y-3">
        <h2 className="font-mono text-xl font-bold">{t('moreTitle')}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {MORE_LINKS.map((item) => (
            <Link key={item.href} href={item.href} className="k-card block hover:border-accent">
              <span className="font-mono text-sm font-bold">{tn(item.key)}</span>
              <span className="mt-1 block font-mono text-xs text-muted">{item.href}</span>
            </Link>
          ))}
          <a
            href="/api/openapi.json"
            target="_blank"
            rel="noopener noreferrer"
            className="k-card block hover:border-accent"
          >
            <span className="font-mono text-sm font-bold">{t('openapiLink')}</span>
            <span className="mt-1 block font-mono text-xs text-muted">/api/openapi.json</span>
          </a>
        </div>
      </section>
    </article>
  );
}
