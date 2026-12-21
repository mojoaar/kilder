import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { publicAlternates } from '@/lib/seo';
import { ADAPTERS } from '@/server/sources/registry';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'docs.adapters' });
  return { title: t('title'), description: t('lead'), alternates: publicAlternates(locale, '/docs/adapters') };
}

export default async function DocsAdaptersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('docs.adapters');
  return (
    <article className="space-y-6">
      <header>
        <p className="k-eyebrow">{"// "}docs/adapters</p>
        <h1 className="mt-2 font-mono text-2xl font-bold sm:text-3xl">{t('title')}</h1>
        <p className="mt-2 max-w-prose text-sm text-muted">{t('lead')}</p>
      </header>

      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="font-mono text-xs uppercase text-muted">
            <tr>
              <th className="py-2 pr-4">{t('name')}</th>
              <th className="py-2">{t('url')}</th>
            </tr>
          </thead>
          <tbody>
            {ADAPTERS.map((adapter) => (
              <tr key={adapter.key} className="border-t border-border">
                <td className="py-2 pr-4 font-mono">{adapter.name}</td>
                <td className="py-2 text-xs text-muted">
                  <a href={adapter.url} target="_blank" rel="noopener noreferrer" className="hover:text-accent">
                    {adapter.url}
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section className="space-y-2">
        <h2 className="font-mono text-base font-bold">{t('howTitle')}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted">{t('howBody')}</p>
      </section>
    </article>
  );
}
