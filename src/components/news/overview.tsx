import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import type { ItemView } from '@/server/items/service';
import type { SubscriptionView } from '@/server/subscriptions/service';
import { ItemCard } from './item-card';

type Props = {
  items: ItemView[];
  subscriptions: SubscriptionView[];
  activeSource?: string;
  sort?: 'asc' | 'desc';
  page?: number;
  hasMore?: boolean;
};

function chipClass(active: boolean): string {
  return active
    ? 'rounded-full border border-accent px-3 py-1 font-mono text-xs text-accent'
    : 'rounded-full border border-border px-3 py-1 font-mono text-xs text-muted hover:text-text';
}

export async function Overview({
  items,
  subscriptions,
  activeSource,
  sort = 'desc',
  page = 1,
  hasMore = false,
}: Props) {
  const t = await getTranslations('overview');

  if (subscriptions.length === 0) {
    return (
      <div className="k-card space-y-3">
        <h2 className="font-mono text-base font-bold">{t('emptyTitle')}</h2>
        <p className="max-w-prose text-sm text-muted">{t('emptyNoSubs')}</p>
        <Link href="/sources" className="k-btn inline-block text-sm">
          {t('pickSources')}
        </Link>
      </div>
    );
  }

  const sortQuery = sort === 'asc' ? { sort } : {};
  const sourceQuery = activeSource ? { source: activeSource } : {};

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <nav className="flex flex-wrap gap-2" aria-label={t('title')}>
          <Link href={{ pathname: '/', query: sortQuery }} className={chipClass(!activeSource)}>
            {t('all')}
          </Link>
          {subscriptions.map((sub) => (
            <Link
              key={sub.sourceId}
              href={{ pathname: '/', query: { source: sub.sourceKey, ...sortQuery } }}
              className={chipClass(activeSource === sub.sourceKey)}
            >
              {sub.sourceName}
            </Link>
          ))}
        </nav>
        <nav className="flex flex-wrap gap-2 sm:ml-auto" aria-label={t('sortAria')}>
          <Link href={{ pathname: '/', query: sourceQuery }} className={chipClass(sort === 'desc')}>
            {t('sortNewest')}
          </Link>
          <Link
            href={{ pathname: '/', query: { ...sourceQuery, sort: 'asc' } }}
            className={chipClass(sort === 'asc')}
          >
            {t('sortOldest')}
          </Link>
        </nav>
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-muted">{t('emptyNoItems')}</p>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            {items.map((item) => (
              <ItemCard key={item.id} item={item} />
            ))}
          </div>
          {page > 1 || hasMore ? (
            <nav className="flex flex-wrap items-center gap-3 pt-1" aria-label={t('paginationAria')}>
              {page > 1 ? (
                <Link
                  href={{
                    pathname: '/',
                    query: { ...sourceQuery, ...sortQuery, ...(page > 2 ? { page: String(page - 1) } : {}) },
                  }}
                  className={chipClass(false)}
                >
                  {t('previous')}
                </Link>
              ) : null}
              <span className="font-mono text-xs text-muted">
                {t('pageLabel', { page })}
              </span>
              {hasMore ? (
                <Link
                  href={{
                    pathname: '/',
                    query: { ...sourceQuery, ...sortQuery, page: String(page + 1) },
                  }}
                  className={chipClass(false)}
                >
                  {t('next')}
                </Link>
              ) : null}
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
