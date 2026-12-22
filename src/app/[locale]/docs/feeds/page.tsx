import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CodeBlock } from '@/components/docs/code-block';
import { buildPageMetadata } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'docs.feeds' });
  return buildPageMetadata({ locale, path: '/docs/feeds', title: t('title'), description: t('lead') });
}

export default async function DocsFeedsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('docs.feeds');
  const urls = `$APP_URL/feeds/<token>/rss.xml\n$APP_URL/feeds/<token>/atom.xml`;

  return (
    <article className="space-y-6">
      <header>
        <p className="k-eyebrow">{"// "}docs/feeds</p>
        <h1 className="mt-2 font-mono text-2xl font-bold sm:text-3xl">{t('title')}</h1>
        <p className="mt-2 max-w-prose text-sm text-muted">{t('lead')}</p>
      </header>

      <section className="space-y-2">
        <h2 className="font-mono text-base font-bold">{t('urlsTitle')}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted">{t('urlsBody')}</p>
        <CodeBlock code={urls} language="text" label="feeds" />
      </section>

      <section className="space-y-2">
        <h2 className="font-mono text-base font-bold">{t('privacyTitle')}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted">{t('privacyBody')}</p>
      </section>

      <section className="space-y-2">
        <h2 className="font-mono text-base font-bold">{t('regenerateTitle')}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted">{t('regenerateBody')}</p>
      </section>
    </article>
  );
}
