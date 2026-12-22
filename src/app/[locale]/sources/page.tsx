import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';
import { SourceList } from '@/components/sources/source-list';
import { SuggestionForm } from '@/components/sources/suggestion-form';
import { listUserSuggestions } from '@/server/suggestions/service';
import { formatDateTime } from '@/lib/datetime';
import { requireUser } from '@/server/auth/guard';
import { getRequestSettings } from '@/server/settings/service';
import { filterSources } from '@/lib/source-filter';
import { listSources } from '@/server/sources/service';
import { listSubscriptions } from '@/server/subscriptions/service';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'sources' });
  return buildPageMetadata({ locale, path: '/sources', title: t('title'), description: t('lead'), private: true });
}


export default async function SourcesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ filter?: string; subscribed?: string }>;
}) {
  const { locale } = await params;
  const { filter, subscribed } = await searchParams;
  setRequestLocale(locale);
  const user = await requireUser();
  const t = await getTranslations('sources');
  const [sources, subscriptions, settings, suggestions] = await Promise.all([
    listSources(),
    listSubscriptions(user.id),
    getRequestSettings(),
    listUserSuggestions(user.id),
  ]);

  const subscribedIds = new Set(subscriptions.map((sub) => sub.sourceId));
  const visibleSources = filterSources(sources, subscribedIds, { query: filter, subscribedOnly: subscribed === '1' }, (s) => s.id);

  return (
    <section>
      <p className="k-eyebrow">{"// "}{t('title')}</p>
      <h1 className="mt-2 font-mono text-2xl font-bold sm:text-3xl">{t('title')}</h1>
      <p className="mt-2 max-w-prose text-sm text-muted">{t('lead')}</p>
      <form method="get" action={locale === 'en' ? '/sources' : `/${locale}/sources`} className="mt-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          name="filter"
          defaultValue={filter ?? ''}
          placeholder={t('filterPlaceholder')}
          className="k-input w-64 max-w-full py-1.5 text-sm"
        />
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" name="subscribed" value="1" defaultChecked={subscribed === '1'} className="h-4 w-4 accent-[var(--k-accent)]" />
          {t('subscribedOnly')}
        </label>
        <button type="submit" className="k-btn px-3 py-1.5 text-sm">
          {t('filterSubmit')}
        </button>
      </form>
      <div className="mt-6">
        <SourceList
          sources={visibleSources}
          subscriptions={subscriptions}
          intervalMinutes={settings.scrapeIntervalMinutes}
        />
      </div>
      <article className="k-card mt-6 space-y-3">
        <header>
          <h2 className="font-mono text-base font-bold">{t('suggestTitle')}</h2>
          <p className="mt-1 max-w-prose text-sm text-muted">{t('suggestLead')}</p>
        </header>
        <SuggestionForm />
        {suggestions.length > 0 ? (
          <div className="space-y-2 border-t border-border pt-3">
            <h3 className="font-mono text-xs uppercase tracking-wide text-muted">{t('suggestionsListTitle')}</h3>
            <ul className="space-y-2">
              {suggestions.map((row) => (
                <li key={row.id} className="flex flex-wrap items-start justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-bold">{row.name}</p>
                    <p className="text-xs text-muted break-all">{row.url}</p>
                    <p className="text-xs text-muted">{formatDateTime(row.createdAt)}</p>
                    {row.adminNote ? <p className="mt-1 text-xs text-muted">{row.adminNote}</p> : null}
                  </div>
                  <span
                    className={`rounded border px-1.5 py-0.5 text-xs ${
                      row.status === 'pending'
                        ? 'border-warning text-warning'
                        : row.status === 'done'
                          ? 'border-success text-success'
                          : 'border-danger text-danger'
                    }`}
                  >
                    {t(`suggestionStatus_${row.status}` as 'suggestionStatus_pending')}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </article>
    </section>
  );
}
