import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import type { ItemView } from '@/server/items/service';
import type { SubscriptionHealth, SubscriptionView } from '@/server/subscriptions/service';
import { ItemCard } from './item-card';
import { RefreshSourceButton } from './refresh-source-button';

import type { ColumnCount } from '@/lib/layout';

export type { ColumnCount } from '@/lib/layout';

type Props = {
  items: ItemView[];
  q?: string;
  subscriptions: SubscriptionView[];
  activeSource?: string;
  tag?: string;
  tags?: string[];
  health?: SubscriptionHealth;
  showTags?: boolean;
  sort?: 'asc' | 'desc' | 'relevance';
  cols?: ColumnCount;
  page?: number;
  hasMore?: boolean;
  total?: number;
  pageSize?: number;
};

function chipClass(active: boolean): string {
  return active
    ? 'rounded-full border border-accent px-3 py-1 font-mono text-xs text-accent'
    : 'rounded-full border border-border px-3 py-1 font-mono text-xs text-muted hover:text-text';
}

function gridClass(cols: ColumnCount): string {
  if (cols === 1) return 'grid grid-cols-1 gap-3';
  if (cols === 4) return 'grid gap-3 md:grid-cols-2 xl:grid-cols-4';
  if (cols === 3) return 'grid gap-3 md:grid-cols-2 lg:grid-cols-3';
  return 'grid gap-3 md:grid-cols-2';
}

type ViewQuery = { source?: string; tag?: string; q?: string; sort?: 'asc' | 'relevance'; cols?: string };

function viewQuery(
  activeSource?: string,
  sort: 'asc' | 'desc' | 'relevance' = 'desc',
  cols: ColumnCount = 2,
  tag?: string,
  q?: string,
): ViewQuery {
  return {
    ...(activeSource ? { source: activeSource } : {}),
    ...(tag ? { tag } : {}),
    ...(q ? { q } : {}),
    ...(sort === 'asc' ? { sort: 'asc' as const } : sort === 'relevance' ? { sort: 'relevance' as const } : {}),
    cols: String(cols),
  };
}

export async function SortToggle({
  sort = 'desc',
  activeSource,
  cols = 2,
  tag,
  q,
}: {
  sort?: 'asc' | 'desc' | 'relevance';
  activeSource?: string;
  cols?: ColumnCount;
  tag?: string;
  q?: string;
}) {
  const t = await getTranslations('overview');

  return (
    <nav className="flex flex-wrap gap-2" aria-label={t('sortAria')}>
      <Link href={{ pathname: '/', query: viewQuery(activeSource, 'desc', cols, tag, q) }} className={chipClass(sort === 'desc')}>
        {t('sortNewest')}
      </Link>
      <Link href={{ pathname: '/', query: viewQuery(activeSource, 'asc', cols, tag, q) }} className={chipClass(sort === 'asc')}>
        {t('sortOldest')}
      </Link>
    </nav>
  );
}

export async function ColumnsToggle({
  sort = 'desc',
  activeSource,
  cols = 2,
  tag,
  q,
}: {
  sort?: 'asc' | 'desc' | 'relevance';
  activeSource?: string;
  cols?: ColumnCount;
  tag?: string;
  q?: string;
}) {
  const t = await getTranslations('overview');

  return (
    <nav className="flex items-center gap-1" aria-label={t('columnsAria')}>
      {([1, 2, 3, 4] as const).map((count) => {
        const label = count === 1 ? t('columnsList') : t('columnsOption', { count });
        return (
          <Link
            key={count}
            href={{ pathname: '/', query: viewQuery(activeSource, sort, count, tag, q) }}
            className={chipClass(cols === count)}
            aria-label={label}
            title={label}
          >
            {count === 1 ? t('columnsList') : count}
          </Link>
        );
      })}
    </nav>
  );
}

export async function Overview({
  items,
  subscriptions,
  activeSource,
  tag,
  q,
  tags = [],
  health = { stale: [], failing: [] },
  showTags = true,
  sort = 'desc',
  cols = 2,
  page = 1,
  hasMore = false,
  total = 0,
  pageSize = 30,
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

  const current = viewQuery(activeSource, sort, cols, tag, q);
  const preserved = viewQuery(activeSource, sort, cols, tag, q);

  return (
    <div className="space-y-4">
      <nav className="flex flex-wrap gap-2" aria-label={t('title')}>
        <Link
          href={{ pathname: '/', query: viewQuery(undefined, sort, cols, tag, q) }}
          className={chipClass(!activeSource)}
        >
          {t('all')}
        </Link>
        {subscriptions.map((sub) => (
          <Link
            key={sub.sourceId}
            href={{ pathname: '/', query: viewQuery(sub.sourceKey, sort, cols, tag, q) }}
            className={chipClass(activeSource === sub.sourceKey)}
          >
            {sub.sourceName}
            {[...health.failing, ...health.stale].some((h) => h.sourceKey === sub.sourceKey) ? (
              <span className="ml-1 text-warning" aria-hidden="true">
                !
              </span>
            ) : null}
          </Link>
        ))}
      </nav>

      {health.stale.length > 0 || health.failing.length > 0 ? (
        <div className="rounded border border-warning px-3 py-2 text-xs text-warning" role="status">
          <span>{t('staleNote')}</span>
          <ul className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {[...health.failing, ...health.stale].map((s) => (
              <li key={s.sourceId} className="inline-flex flex-wrap items-center gap-2">
                <span>{s.sourceName}</span>
                <RefreshSourceButton sourceId={s.sourceId} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {tags.length > 0 ? (
        <nav className="flex flex-wrap gap-2" aria-label={t('tagsAria')}>
          <Link href={{ pathname: '/', query: viewQuery(activeSource, sort, cols, undefined, q) }} className={chipClass(!tag)}>
            {t('allTags')}
          </Link>
          {tags.map((name) => (
            <Link
              key={name}
              href={{ pathname: '/', query: viewQuery(activeSource, sort, cols, name, q) }}
              className={chipClass(tag === name)}
            >
              #{name}
            </Link>
          ))}
        </nav>
      ) : null}

      {items.length === 0 ? (
        <div className="space-y-2">
          <p className="text-sm text-muted">{q ? t('noSearchResults', { q }) : t('emptyNoItems')}</p>
          {q ? (
            <Link
              href={{ pathname: '/', query: viewQuery(activeSource, 'desc', cols, tag) }}
              className={chipClass(false)}
            >
              {t('clearSearch')}
            </Link>
          ) : null}
        </div>
      ) : (
        <>
          <div className={gridClass(cols)} data-columns={cols} data-view={current.sort ?? 'desc'}>
            {items.map((item) => (
              <ItemCard key={item.id} item={item} showTags={showTags} query={q} cols={cols} />
            ))}
          </div>
          {page > 1 || hasMore ? (
            <nav className="flex flex-wrap items-center gap-3 pt-1" aria-label={t('paginationAria')}>
              {page > 1 ? (
                <Link
                  href={{
                    pathname: '/',
                    query: { ...preserved, ...(page > 2 ? { page: String(page - 1) } : {}) },
                  }}
                  className={chipClass(false)}
                >
                  {t('previous')}
                </Link>
              ) : null}
              <span className="font-mono text-xs text-muted">
                {t('pageOf', { page, pages: Math.max(page, Math.ceil(total / pageSize) || 1) })}
              </span>
              {hasMore ? (
                <Link
                  href={{ pathname: '/', query: { ...preserved, page: String(page + 1) } }}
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
