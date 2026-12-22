import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CodeBlock } from '@/components/docs/code-block';
import { buildPageMetadata } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'docs.mcp' });
  return buildPageMetadata({ locale, path: '/docs/mcp', title: t('title'), description: t('lead') });
}

const TOOLS = [
  'list_sources',
  'list_subscriptions',
  'subscribe_source',
  'unsubscribe_source',
  'list_items',
  'get_item',
  'set_item_state',
] as const;

export default async function DocsMcpPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('docs.mcp');
  const baseUrl = (process.env.APP_URL ?? 'https://kilder.example.com').replace(/\/$/, '');
  const endpoint = `${baseUrl}/api/mcp`;

  const generic = JSON.stringify(
    { mcpServers: { kilder: { type: 'http', url: endpoint, headers: { Authorization: 'Bearer kilder_pat_...' } } } },
    null,
    2,
  );
  const openCode = JSON.stringify(
    {
      $schema: 'https://opencode.ai/config.json',
      mcp: {
        servers: {
          kilder: {
            type: 'remote',
            url: endpoint,
            oauth: false,
            headers: { Authorization: 'Bearer {env:KILDER_TOKEN}' },
          },
        },
      },
    },
    null,
    2,
  );
  const openCodeCli = `opencode mcp add kilder --global --url "${endpoint}" \\\n  --header 'Authorization=Bearer {env:KILDER_TOKEN}'\nopencode mcp list`;
  const pi = JSON.stringify(
    { mcpServers: { kilder: { url: endpoint, headers: { Authorization: 'Bearer ${KILDER_TOKEN}' } } } },
    null,
    2,
  );
  const piCli = `pi mcp add kilder --url "${endpoint}" --bearer-token-env-var KILDER_TOKEN\npi mcp list`;
  const omp = JSON.stringify(
    {
      $schema: 'https://raw.githubusercontent.com/can1357/oh-my-pi/main/packages/coding-agent/src/config/mcp-schema.json',
      mcpServers: {
        kilder: {
          type: 'http',
          url: endpoint,
          headers: { Authorization: 'Bearer kilder_pat_...' },
        },
      },
    },
    null,
    2,
  );

  return (
    <article className="space-y-8">
      <header>
        <p className="k-eyebrow">{"// "}docs/mcp</p>
        <h1 className="mt-2 font-mono text-2xl font-bold sm:text-3xl">{t('title')}</h1>
        <p className="mt-2 max-w-prose text-sm text-muted">{t('lead')}</p>
      </header>

      <section className="space-y-2">
        <h2 className="font-mono text-base font-bold">{t('authTitle')}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted">{t('authBody')}</p>
      </section>

      <section className="space-y-4">
        <div className="space-y-2">
          <h2 className="font-mono text-base font-bold">{t('clientsTitle')}</h2>
          <p className="max-w-prose text-sm leading-relaxed text-muted">{t('clientsNote')}</p>
        </div>

        <div className="k-card space-y-2">
          <h3 className="font-mono text-sm font-bold">{t('openCodeTitle')}</h3>
          <p className="max-w-prose text-sm text-muted">{t('openCodeNote')}</p>
          <CodeBlock code={openCode} language="json" label="opencode.json" />
          <p className="max-w-prose text-sm text-muted">{t('cliNote')}</p>
          <CodeBlock code={openCodeCli} language="bash" label="bash" />
        </div>

        <div className="k-card space-y-2">
          <h3 className="font-mono text-sm font-bold">{t('piTitle')}</h3>
          <p className="max-w-prose text-sm text-muted">{t('piNote')}</p>
          <CodeBlock code={pi} language="json" label="~/.pi/agent/mcp.json" />
          <p className="max-w-prose text-sm text-muted">{t('cliNote')}</p>
          <CodeBlock code={piCli} language="bash" label="bash" />
        </div>

        <div className="k-card space-y-2">
          <h3 className="font-mono text-sm font-bold">{t('ompTitle')}</h3>
          <p className="max-w-prose text-sm text-muted">{t('ompNote')}</p>
          <CodeBlock code={omp} language="json" label="~/.omp/agent/mcp.json" />
        </div>

        <div className="k-card space-y-2">
          <h3 className="font-mono text-sm font-bold">{t('configTitle')}</h3>
          <p className="max-w-prose text-sm text-muted">{t('configNote')}</p>
          <CodeBlock code={generic} language="json" label="mcp.json" />
        </div>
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
