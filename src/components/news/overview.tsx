import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { viewQuery, type ColumnCount, type StateFilter } from '@/lib/layout';
import type { ItemView } from '@/server/items/service';
import type { SubscriptionHealth, SubscriptionView } from '@/server/subscriptions/service';
import { FilterRail } from './filter-rail';
import { ItemCard } from './item-card';
import { MarkPageReadButton } from './mark-page-read-button';
import { RefreshSourceButton } from './refresh-source-button';

export type { ColumnCount, StateFilter } from '@/lib/layout';

type Props = {
  locale: string;
  items: ItemView[];
  q?: string;
  state?: StateFilter;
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

function railItemClass(active: boolean): string {
  return active
    ? 'flex items-center justify-between gap-2 rounded bg-accent/10 px-2.5 py-1.5 font-mono text-xs font-medium text-accent'
    : 'flex items-center justify-between gap-2 rounded px-2.5 py-1.5 font-mono text-xs text-muted hover:bg-surface-2/60 hover:text-text';
}

function gridClass(cols: ColumnCount): string {
  if (cols === 1) return 'grid grid-cols-1 gap-3';
  if (cols === 4) return 'grid gap-3 md:grid-cols-2 xl:grid-cols-4';
  if (cols === 3) return 'grid gap-3 md:grid-cols-2 lg:grid-cols-3';
  return 'grid gap-3 md:grid-cols-2';
}

export async function SortToggle({
  sort = 'desc',
  activeSource,
  cols = 2,
  tag,
  q,
  state = 'all',
}: {
  sort?: 'asc' | 'desc' | 'relevance';
  activeSource?: string;
  cols?: ColumnCount;
  tag?: string;
  q?: string;
  state?: StateFilter;
}) {
  const t = await getTranslations('overview');

  return (
    <nav className="flex flex-wrap gap-2" aria-label={t('sortAria')}>
      {q ? (
        <Link
          href={{ pathname: '/', query: viewQuery(activeSource, 'relevance', cols, tag, q, state) }}
          className={chipClass(sort === 'relevance')}
        >
          {t('sortRelevance')}
        </Link>
      ) : null}
      <Link href={{ pathname: '/', query: viewQuery(activeSource, 'desc', cols, tag, q, state) }} className={chipClass(sort === 'desc')}>
        {t('sortNewest')}
      </Link>
      <Link href={{ pathname: '/', query: viewQuery(activeSource, 'asc', cols, tag, q, state) }} className={chipClass(sort === 'asc')}>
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
  state = 'all',
}: {
  sort?: 'asc' | 'desc' | 'relevance';
  activeSource?: string;
  cols?: ColumnCount;
  tag?: string;
  q?: string;
  state?: StateFilter;
}) {
  const t = await getTranslations('overview');

  return (
    <nav className="flex items-center gap-1" aria-label={t('columnsAria')}>
      {([1, 2, 3, 4] as const).map((count) => {
        const label = count === 1 ? t('columnsList') : t('columnsOption', { count });
        return (
          <Link
            key={count}
            href={{ pathname: '/', query: viewQuery(activeSource, sort, count, tag, q, state) }}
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
  locale,
  items,
  subscriptions,
  activeSource,
  tag,
  q,
  state = 'all',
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

  if (subscriptions.length === 0 && state !== 'saved') {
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

  const current = viewQuery(activeSource, sort, cols, tag, q, state);
  const preserved = viewQuery(activeSource, sort, cols, tag, q, state);
  const unreadVisibleIds = items.filter((i) => !i.read).map((i) => i.id);
  const activeCount =
    (activeSource ? 1 : 0) + (tag ? 1 : 0) + (q ? 1 : 0) + (state !== 'all' ? 1 : 0);
  const clearHref =
    activeCount > 0
      ? { pathname: '/' as const, query: viewQuery(undefined, 'desc', cols, undefined, undefined, 'all') }
      : null;

  return (
    <div className="space-y-4 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-6 lg:space-y-0">
      <FilterRail
        toggleLabel={t('filters')}
        activeCount={activeCount}
        clearHref={clearHref}
        clearLabel={t('clearFilters')}
      >
        <form method="get" action={locale === 'en' ? '/' : `/${locale}`} className="space-y-2">
          {activeSource ? <input type="hidden" name="source" value={activeSource} /> : null}
          {activeTagOrEmpty(tag) ? <input type="hidden" name="tag" value={tag} /> : null}
          {state !== 'all' ? <input type="hidden" name="state" value={state} /> : null}
          {sort === 'asc' ? <input type="hidden" name="sort" value="asc" /> : null}
          {sort === 'desc' && q ? <input type="hidden" name="sort" value="desc" /> : null}
          {sort === 'relevance' && q ? <input type="hidden" name="sort" value="relevance" /> : null}
          <input type="hidden" name="cols" value={String(cols)} />
          <div className="flex items-center gap-1.5">
            <input
              type="search"
              name="q"
              defaultValue={q ?? ''}
              placeholder={t('searchPlaceholder')}
              maxLength={100}
              className="k-input min-w-0 flex-1 py-1.5 text-sm"
            />
            <button type="submit" className="k-btn shrink-0 px-2.5 py-1.5 text-xs">
              {t('searchSubmit')}
            </button>
          </div>
          {q ? (
            <div>
              <Link
                href={{ pathname: '/', query: viewQuery(activeSource, 'desc', cols, tag, undefined, state) }}
                className="font-mono text-xs text-muted hover:text-text"
              >
                {t('clearSearch')}
              </Link>
            </div>
          ) : null}
        </form>

        <nav
          className="grid grid-cols-3 rounded border border-border bg-surface-2/40 p-0.5 font-mono text-xs"
          aria-label={t('stateAria')}
        >
          {(
            [
              { key: 'all', label: t('stateAll') },
              { key: 'unread', label: t('stateUnread') },
              { key: 'saved', label: t('stateSaved') },
            ] as const
          ).map((opt) => (
            <Link
              key={opt.key}
              href={{ pathname: '/', query: viewQuery(activeSource, sort, cols, tag, q, opt.key) }}
              className={
                state === opt.key
                  ? 'rounded bg-accent/15 px-2 py-1 text-center font-medium text-accent'
                  : 'rounded px-2 py-1 text-center text-muted hover:text-text'
              }
            >
              {opt.label}
            </Link>
          ))}
        </nav>

        {subscriptions.length > 0 ? (
          <div className="space-y-1.5">
            <h2 className="font-mono text-[11px] uppercase tracking-wider text-muted">{t('sourcesLabel')}</h2>
            <nav className="flex flex-col gap-0.5" aria-label={t('title')}>
              <Link
                href={{ pathname: '/', query: viewQuery(undefined, sort, cols, tag, q, state) }}
                className={railItemClass(!activeSource)}
              >
                <span className="truncate">{t('all')}</span>
              </Link>
              {subscriptions.map((sub) => {
                const flagged = [...health.failing, ...health.stale].some((h) => h.sourceKey === sub.sourceKey);
                return (
                  <Link
                    key={sub.sourceId}
                    href={{ pathname: '/', query: viewQuery(sub.sourceKey, sort, cols, tag, q, state) }}
                    className={railItemClass(activeSource === sub.sourceKey)}
                  >
                    <span className="truncate">{sub.sourceName}</span>
                    {flagged ? (
                      <span className="shrink-0 text-warning" aria-hidden="true">
                        !
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </nav>
          </div>
        ) : null}

        {tags.length > 0 ? (
          <div className="space-y-2">
            <h2 className="font-mono text-[11px] uppercase tracking-wider text-muted">{t('tagsLabel')}</h2>
            <nav className="flex flex-wrap gap-1.5" aria-label={t('tagsAria')}>
              <Link
                href={{ pathname: '/', query: viewQuery(activeSource, sort, cols, undefined, q, state) }}
                className={chipClass(!tag)}
              >
                {t('allTags')}
              </Link>
              {tags.map((name) => (
                <Link
                  key={name}
                  href={{ pathname: '/', query: viewQuery(activeSource, sort, cols, name, q, state) }}
                  className={chipClass(tag === name)}
                >
                  #{name}
                </Link>
              ))}
            </nav>
          </div>
        ) : null}
      </FilterRail>

      <div className="min-w-0 space-y-4">
        {unreadVisibleIds.length > 0 ? (
          <div className="flex items-center justify-end">
            <MarkPageReadButton itemIds={unreadVisibleIds} />
          </div>
        ) : null}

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

        {items.length === 0 ? (
          <div className="space-y-2">
            <p className="text-sm text-muted">{q ? t('noSearchResults', { q }) : t('emptyNoItems')}</p>
            {q ? (
              <Link
                href={{ pathname: '/', query: viewQuery(activeSource, 'desc', cols, tag, undefined, state) }}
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
    </div>
  );
}

function activeTagOrEmpty(tag: string | undefined): tag is string {
  return Boolean(tag);
}
