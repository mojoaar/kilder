import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CodeBlock } from '@/components/docs/code-block';
import { publicAlternates } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'docs.mcp' });
  return { title: t('title'), description: t('lead'), alternates: publicAlternates(locale, '/docs/mcp') };
}

const TOOLS = ['list_sources', 'list_subscriptions', 'subscribe_source', 'unsubscribe_source', 'list_items', 'get_item'] as const;

export default async function DocsMcpPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('docs.mcp');
  const baseUrl = process.env.APP_URL ?? 'https://kilder.example.com';
  const config = JSON.stringify(
    {
      mcpServers: {
        kilder: {
          type: 'http',
          url: `${baseUrl.replace(/\/$/, '')}/api/mcp`,
          headers: { Authorization: 'Bearer kilder_pat_...' },
        },
      },
    },
    null,
    2,
  );

  return (
    <article className="space-y-6">
      <header>
        <p className="k-eyebrow">{"// "}docs/mcp</p>
        <h1 className="mt-2 font-mono text-2xl font-bold sm:text-3xl">{t('title')}</h1>
        <p className="mt-2 max-w-prose text-sm text-muted">{t('lead')}</p>
      </header>

      <section className="space-y-2">
        <h2 className="font-mono text-base font-bold">{t('authTitle')}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted">{t('authBody')}</p>
      </section>

      <section className="space-y-2">
        <h2 className="font-mono text-base font-bold">{t('configTitle')}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted">{t('configNote')}</p>
        <CodeBlock code={config} label="json" />
      </section>

      <section className="space-y-2">
        <h2 className="font-mono text-base font-bold">{t('toolsTitle')}</h2>
        <div className="k-card divide-y divide-border">
          {TOOLS.map((tool) => (
            <div key={tool} className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0 sm:flex-row sm:gap-4">
              <code className="font-mono text-sm text-accent sm:w-48">{tool}</code>
              <p className="text-sm text-muted">{t(`tools.${tool}`)}</p>
            </div>
          ))}
        </div>
      </section>
    </article>
  );
}
