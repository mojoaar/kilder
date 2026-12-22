import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CodeBlock } from '@/components/docs/code-block';
import { API_EXAMPLES, ERROR_EXAMPLE, QUICK_START, RATE_LIMIT_HEADERS } from '@/lib/docs/api-examples';
import { buildPageMetadata } from '@/lib/seo';
import { buildOpenApiDocument } from '@/server/api/openapi';
import { ALL_ROUTES } from '@/server/api/routes';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'docs.api' });
  return buildPageMetadata({ locale, path: '/docs/api', title: t('title'), description: t('lead') });
}

type Parameter = {
  name: string;
  in: string;
  required?: boolean;
  description?: string;
  schema?: { type?: string; description?: string };
};

type Operation = {
  summary?: string;
  parameters?: Parameter[];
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
  const operations = Object.entries(doc.paths ?? {}).flatMap(([path, methods]) =>
    Object.entries(methods)
      .sort(([a], [b]) => METHOD_ORDER.indexOf(a) - METHOD_ORDER.indexOf(b))
      .map(([method, operation]) => ({
        path,
        method,
        upper: method.toUpperCase(),
        operation,
      })),
  );

  return (
    <article className="space-y-8">
      <header>
        <p className="k-eyebrow">{"// "}docs/api</p>
        <h1 className="mt-2 font-mono text-2xl font-bold sm:text-3xl">{t('title')}</h1>
        <p className="mt-2 max-w-prose text-sm text-muted">{t('lead')}</p>
      </header>

      <section className="space-y-2">
        <h2 className="font-mono text-base font-bold">{t('authTitle')}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted">{t('authBody')}</p>
        <CodeBlock
          code={`Authorization: Bearer $KILDER_TOKEN`}
          language="http"
          label={t('authLabel')}
        />
      </section>

      <section className="space-y-3">
        <h2 className="font-mono text-base font-bold">{t('quickStartTitle')}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted">{t('quickStartNote')}</p>
        <div className="space-y-3">
          {QUICK_START.map((example) => (
            <div key={example.key} className="space-y-1">
              <h3 className="font-mono text-sm font-bold">{t(`quickStart.${example.key}`)}</h3>
              <CodeBlock code={example.code} language={example.language} />
            </div>
          ))}
        </div>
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
        {operations.map(({ path, upper, operation }) => {
          const key = `${upper} ${path}`;
          const scope = scopes.get(key);
          const example = API_EXAMPLES[key];
          const parameters = operation.parameters ?? [];
          return (
            <div key={key} className="k-card space-y-3">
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
              {parameters.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-xs">
                    <thead className="font-mono text-muted uppercase">
                      <tr>
                        <th className="py-1 pr-3">{t('paramName')}</th>
                        <th className="py-1 pr-3">{t('paramIn')}</th>
                        <th className="py-1 pr-3">{t('paramType')}</th>
                        <th className="py-1 pr-3">{t('paramRequired')}</th>
                        <th className="py-1">{t('paramDescription')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {parameters.map((param) => (
                        <tr key={`${param.in}-${param.name}`} className="border-t border-border align-top">
                          <td className="py-1 pr-3 font-mono text-accent whitespace-nowrap">{param.name}</td>
                          <td className="py-1 pr-3 font-mono">{param.in}</td>
                          <td className="py-1 pr-3 font-mono">{param.schema?.type ?? 'string'}</td>
                          <td className="py-1 pr-3 font-mono">{param.required ? t('yes') : t('no')}</td>
                          <td className="py-1 text-muted">{param.description ?? param.schema?.description ?? ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-muted">{t('noParams')}</p>
              )}
              {example ? (
                <div className="grid gap-3 lg:grid-cols-2">
                  <div className="min-w-0 space-y-1">
                    <h4 className="font-mono text-xs text-muted uppercase">{t('requestLabel')}</h4>
                    <CodeBlock code={example.request} language="bash" label="bash" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <h4 className="font-mono text-xs text-muted uppercase">{t('responseLabel')}</h4>
                    {example.response !== null ? (
                      <CodeBlock code={example.response} language="json" label="json" />
                    ) : (
                      <p className="rounded border border-border bg-surface-2 p-3 font-mono text-xs text-muted">
                        {t('noBody')}
                      </p>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </section>

      <section className="space-y-2">
        <h2 className="font-mono text-base font-bold">{t('paginationTitle')}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted">{t('paginationBody')}</p>
      </section>

      <section className="space-y-3">
        <h2 className="font-mono text-base font-bold">{t('errorsTitle')}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted">{t('errorsBody')}</p>
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="min-w-0 space-y-1">
            <h3 className="font-mono text-xs text-muted uppercase">{t('errorLabel')}</h3>
            <CodeBlock code={ERROR_EXAMPLE} language="json" label="json" />
          </div>
          <div className="min-w-0 space-y-1">
            <h3 className="font-mono text-xs text-muted uppercase">{t('rateLimitLabel')}</h3>
            <CodeBlock code={RATE_LIMIT_HEADERS} language="http" label="http" />
          </div>
        </div>
      </section>
    </article>
  );
}
