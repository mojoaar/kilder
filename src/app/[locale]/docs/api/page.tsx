import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CodeBlock } from '@/components/docs/code-block';
import { publicAlternates } from '@/lib/seo';
import { buildOpenApiDocument } from '@/server/api/openapi';
import { ALL_ROUTES } from '@/server/api/routes';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'docs.api' });
  return { title: t('title'), description: t('lead'), alternates: publicAlternates(locale, '/docs/api') };
}

type Operation = {
  summary?: string;
  parameters?: { name: string; in: string; required?: boolean; schema?: { type?: string } }[];
};

const METHOD_ORDER = ['get', 'put', 'post', 'delete'];

export default async function DocsApiPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('docs.api');
  const doc = (await buildOpenApiDocument()) as { paths?: Record<string, Record<string, Operation>> };
  const scopes = new Map(
    ALL_ROUTES.map((route) => [
      `${route.metadata.method} ${route.metadata.path.replace(/\[([^\]]+)\]/g, '{$1}')}`,
      route.metadata.scope,
    ]),
  );
  const paths = Object.entries(doc.paths ?? {});
  const curl = `curl -H "Authorization: Bearer kilder_pat_..." \\\n  "$APP_URL/api/v1/items?limit=10"`;

  return (
    <article className="space-y-6">
      <header>
        <p className="k-eyebrow">{"// "}docs/api</p>
        <h1 className="mt-2 font-mono text-2xl font-bold sm:text-3xl">{t('title')}</h1>
        <p className="mt-2 max-w-prose text-sm text-muted">{t('lead')}</p>
      </header>

      <section className="space-y-2">
        <h2 className="font-mono text-base font-bold">{t('authTitle')}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted">{t('authBody')}</p>
      </section>

      <section className="space-y-2">
        <h2 className="font-mono text-base font-bold">{t('openapiTitle')}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted">{t('openapiBody')}</p>
        <a href="/api/openapi.json" className="text-sm text-accent hover:underline">
          {t('openapiLink')} ↗
        </a>
      </section>

      <section className="space-y-3">
        <h2 className="font-mono text-base font-bold">{t('endpointsTitle')}</h2>
        {paths.map(([path, operations]) => (
          <div key={path} className="k-card space-y-2">
            <h3 className="font-mono text-sm font-bold">{path}</h3>
            {Object.entries(operations)
              .sort(([a], [b]) => METHOD_ORDER.indexOf(a) - METHOD_ORDER.indexOf(b))
              .map(([method, operation]) => {
                const upper = method.toUpperCase();
                const scope = scopes.get(`${upper} ${path}`);
                return (
                  <div key={method} className="space-y-1 border-t border-border pt-2 first:border-t-0 first:pt-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded border border-accent px-1.5 py-0.5 font-mono text-xs text-accent">
                        {upper}
                      </span>
                      <span className="font-mono text-xs text-muted">{path}</span>
                      {scope ? (
                        <span className="rounded border border-border px-1.5 py-0.5 font-mono text-xs text-muted">
                          {t('scope')}: {scope}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-sm text-muted">{operation.summary}</p>
                    {operation.parameters && operation.parameters.length > 0 ? (
                      <div className="text-xs text-muted">
                        <span className="font-mono uppercase">{t('params')}:</span>{' '}
                        {operation.parameters
                          .map(
                            (param) =>
                              `${param.name} (${param.in}${param.schema?.type ? `, ${param.schema.type}` : ''}${param.required ? ', required' : ''})`,
                          )
                          .join(', ')}
                      </div>
                    ) : (
                      <div className="text-xs text-muted">{t('noParams')}</div>
                    )}
                  </div>
                );
              })}
          </div>
        ))}
      </section>

      <section className="space-y-2">
        <h2 className="font-mono text-base font-bold">{t('errorsTitle')}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted">{t('errorsBody')}</p>
      </section>

      <section className="space-y-2">
        <h2 className="font-mono text-base font-bold">{t('curlTitle')}</h2>
        <CodeBlock code={curl} label="bash" />
      </section>
    </article>
  );
}
