import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import type { ItemView } from '@/server/items/service';
import type { SubscriptionView } from '@/server/subscriptions/service';
import { ItemCard } from './item-card';

import type { ColumnCount } from '@/lib/layout';

export type { ColumnCount } from '@/lib/layout';

type Props = {
  items: ItemView[];
  subscriptions: SubscriptionView[];
  activeSource?: string;
  tag?: string;
  tags?: string[];
  showTags?: boolean;
  sort?: 'asc' | 'desc';
  cols?: ColumnCount;
  page?: number;
  hasMore?: boolean;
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

type ViewQuery = { source?: string; tag?: string; sort?: 'asc'; cols?: string };

function viewQuery(
  activeSource?: string,
  sort: 'asc' | 'desc' = 'desc',
  cols: ColumnCount = 2,
  tag?: string,
): ViewQuery {
  return {
    ...(activeSource ? { source: activeSource } : {}),
    ...(tag ? { tag } : {}),
    ...(sort === 'asc' ? { sort: 'asc' as const } : {}),
    cols: String(cols),
  };
}

export async function SortToggle({
  sort = 'desc',
  activeSource,
  cols = 2,
  tag,
}: {
  sort?: 'asc' | 'desc';
  activeSource?: string;
  cols?: ColumnCount;
  tag?: string;
}) {
  const t = await getTranslations('overview');

  return (
    <nav className="flex flex-wrap gap-2" aria-label={t('sortAria')}>
      <Link href={{ pathname: '/', query: viewQuery(activeSource, 'desc', cols, tag) }} className={chipClass(sort === 'desc')}>
        {t('sortNewest')}
      </Link>
      <Link href={{ pathname: '/', query: viewQuery(activeSource, 'asc', cols, tag) }} className={chipClass(sort === 'asc')}>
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
}: {
  sort?: 'asc' | 'desc';
  activeSource?: string;
  cols?: ColumnCount;
  tag?: string;
}) {
  const t = await getTranslations('overview');

  return (
    <nav className="flex items-center gap-1" aria-label={t('columnsAria')}>
      {([1, 2, 3, 4] as const).map((count) => {
        const label = count === 1 ? t('columnsList') : t('columnsOption', { count });
        return (
          <Link
            key={count}
            href={{ pathname: '/', query: viewQuery(activeSource, sort, count, tag) }}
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
  tags = [],
  showTags = true,
  sort = 'desc',
  cols = 2,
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

  const current = viewQuery(activeSource, sort, cols, tag);
  const preserved = viewQuery(activeSource, sort, cols, tag);

  return (
    <div className="space-y-4">
      <nav className="flex flex-wrap gap-2" aria-label={t('title')}>
        <Link
          href={{ pathname: '/', query: viewQuery(undefined, sort, cols, tag) }}
          className={chipClass(!activeSource)}
        >
          {t('all')}
        </Link>
        {subscriptions.map((sub) => (
          <Link
            key={sub.sourceId}
            href={{ pathname: '/', query: viewQuery(sub.sourceKey, sort, cols, tag) }}
            className={chipClass(activeSource === sub.sourceKey)}
          >
            {sub.sourceName}
          </Link>
        ))}
      </nav>

      {tags.length > 0 ? (
        <nav className="flex flex-wrap gap-2" aria-label={t('tagsAria')}>
          <Link href={{ pathname: '/', query: viewQuery(activeSource, sort, cols) }} className={chipClass(!tag)}>
            {t('allTags')}
          </Link>
          {tags.map((name) => (
            <Link
              key={name}
              href={{ pathname: '/', query: viewQuery(activeSource, sort, cols, name) }}
              className={chipClass(tag === name)}
            >
              #{name}
            </Link>
          ))}
        </nav>
      ) : null}

      {items.length === 0 ? (
        <p className="text-sm text-muted">{t('emptyNoItems')}</p>
      ) : (
        <>
          <div className={gridClass(cols)} data-columns={cols} data-view={current.sort ?? 'desc'}>
            {items.map((item) => (
              <ItemCard key={item.id} item={item} showTags={showTags} />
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
              <span className="font-mono text-xs text-muted">{t('pageLabel', { page })}</span>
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
