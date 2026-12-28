import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { buildPageMetadata } from '@/lib/seo';

const RELEASES_URL = 'https://github.com/mojoaar/kilder/releases';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'docs.android' });
  return buildPageMetadata({ locale, path: '/docs/android', title: t('title'), description: t('lead') });
}

const SECTIONS = [
  { key: 'install', title: 'installTitle', body: 'installBody' },
  { key: 'connect', title: 'connectTitle', body: 'connectBody' },
  { key: 'sync', title: 'syncTitle', body: 'syncBody' },
  { key: 'read', title: 'readTitle', body: 'readBody' },
  { key: 'offline', title: 'offlineTitle', body: 'offlineBody' },
  { key: 'updates', title: 'updatesTitle', body: 'updatesBody' },
] as const;

export default async function DocsAndroidPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('docs.android');

  return (
    <article className="space-y-6">
      <header>
        <p className="k-eyebrow">{"// "}docs/android</p>
        <h1 className="mt-2 font-mono text-2xl font-bold sm:text-3xl">{t('title')}</h1>
        <p className="mt-2 max-w-prose text-sm text-muted">{t('lead')}</p>
      </header>

      {SECTIONS.map((section) => (
        <section key={section.key} className="space-y-2">
          <h2 className="font-mono text-base font-bold">{t(section.title)}</h2>
          <p className="max-w-prose text-sm leading-relaxed text-muted">{t(section.body)}</p>
          {section.key === 'install' ? (
            <a
              href={RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block text-sm text-accent hover:underline"
            >
              {t('download')} ↗
            </a>
          ) : null}
        </section>
      ))}
    </article>
  );
}
