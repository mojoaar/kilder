import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { publicAlternates } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'docs.overview' });
  return { title: t('title'), description: t('lead'), alternates: publicAlternates(locale, '/docs') };
}

const SECTION_KEYS = ['sources', 'subscriptions', 'access'] as const;

export default async function DocsOverviewPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('docs.overview');
  return (
    <article className="space-y-6">
      <header>
        <p className="k-eyebrow">{"// "}docs</p>
        <h1 className="mt-2 font-mono text-2xl font-bold sm:text-3xl">{t('title')}</h1>
        <p className="mt-2 max-w-prose text-sm text-muted">{t('lead')}</p>
      </header>
      <p className="max-w-prose text-sm leading-relaxed">{t('intro')}</p>
      <section className="space-y-3">
        <h2 className="font-mono text-base font-bold">{t('sectionsTitle')}</h2>
        <div className="space-y-3">
          {SECTION_KEYS.map((key) => (
            <div key={key} className="k-card">
              <h3 className="font-mono text-sm font-bold">{t(`sections.${key}.title`)}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted">{t(`sections.${key}.body`)}</p>
            </div>
          ))}
        </div>
      </section>
    </article>
  );
}
