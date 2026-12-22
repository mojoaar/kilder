import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ColumnsToggle, Overview, SortToggle } from '@/components/news/overview';
import { AutoRefresh } from '@/components/news/auto-refresh';
import { parseColumns } from '@/lib/layout';
import { Link } from '@/i18n/navigation';
import { buildPageMetadata } from '@/lib/seo';
import { getCurrentUser } from '@/server/auth/session';
import { listItems } from '@/server/items/service';
import { listSubscriptions, summarizeSubscriptionHealth } from '@/server/subscriptions/service';
import { getRequestSettings } from '@/server/settings/service';
import { feedUrls, getFeedToken } from '@/server/feeds/tokens';

const FEATURES = ['feeds', 'api', 'mcp', 'pwa', 'i18n'] as const;
const STEPS = ['one', 'two', 'three'] as const;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const user = await getCurrentUser();
  if (!user) {
    const t = await getTranslations({ locale, namespace: 'landing' });
    return buildPageMetadata({ locale, path: '/', title: t('title'), description: t('lead') });
  }
  const urls = feedUrls(await getFeedToken(user.id));
  return {
    robots: { index: false, follow: false },
    alternates: {
      types: { 'application/rss+xml': urls.rss, 'application/atom+xml': urls.atom },
    },
  };
}

export default async function HomePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ source?: string; tag?: string; q?: string; sort?: string; page?: string; cols?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await getCurrentUser();

  if (!user) {
    const t = await getTranslations('landing');
    return (
      <div className="space-y-10">
        <section className="space-y-4">
          <p className="k-eyebrow">{"// "}{t('eyebrow')}</p>
          <h1 className="max-w-2xl font-mono text-3xl font-bold sm:text-4xl">{t('title')}</h1>
          <div className="k-card inline-block font-mono text-sm">
            <span className="text-accent">{t('prompt')}</span>
          </div>
          <p className="max-w-2xl text-sm leading-relaxed text-muted sm:text-base">{t('lead')}</p>
          <div className="flex flex-wrap gap-3">
            <Link href="/signup" className="k-btn px-4 py-2 text-sm">
              {t('ctaSignup')}
            </Link>
            <Link href="/docs" target="_blank" rel="noopener noreferrer" className="k-btn-ghost px-4 py-2 text-sm">
              {t('ctaDocs')}
            </Link>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="font-mono text-base font-bold">{t('featuresTitle')}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((key, index) => (
              <article key={key} className="k-card space-y-1">
                <span className="font-mono text-xs text-accent">{String(index + 1).padStart(2, '0')}</span>
                <h3 className="font-mono text-sm font-bold">{t(`features.${key}.title`)}</h3>
                <p className="text-sm leading-relaxed text-muted">{t(`features.${key}.body`)}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="font-mono text-base font-bold">{t('stepsTitle')}</h2>
          <ol className="space-y-3">
            {STEPS.map((key, index) => (
              <li key={key} className="flex gap-3">
                <span className="font-mono text-sm text-accent">{String(index + 1).padStart(2, '0')}</span>
                <div>
                  <h3 className="font-mono text-sm font-bold">{t(`steps.${key}.title`)}</h3>
                  <p className="mt-1 max-w-prose text-sm text-muted">{t(`steps.${key}.body`)}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    );
  }

  const { source, tag: rawTag, q: rawQ, sort: rawSort, page: rawPage, cols: rawCols } = await searchParams;
  const q = rawQ?.trim().slice(0, 100) || undefined;
  const sort =
    rawSort === 'asc'
      ? 'asc'
      : rawSort === 'desc'
        ? 'desc'
        : rawSort === 'relevance'
          ? 'relevance'
          : q
            ? 'relevance'
            : 'desc';
  const savedCols = parseColumns((user as { columns?: string | null }).columns);
  const cols = rawCols === undefined ? savedCols : parseColumns(rawCols, savedCols);
  const parsedPage = Number.parseInt(rawPage ?? '1', 10);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
  const [subscriptions, settings] = await Promise.all([listSubscriptions(user.id), getRequestSettings()]);
  const pageSize = settings.pageSize;
  const activeSource =
    source && subscriptions.some((sub) => sub.sourceKey === source) ? source : undefined;
  const availableTags = [...new Set(subscriptions.flatMap((sub) => sub.tags))].sort();
  const activeTag = rawTag && availableTags.includes(rawTag) ? rawTag : undefined;
  const health = summarizeSubscriptionHealth(subscriptions, settings.scrapeIntervalMinutes);
  const result =
    subscriptions.length > 0
      ? await listItems({
          userId: user.id,
          sourceKey: activeSource,
          tag: activeTag,
          q,
          order: sort,
          limit: pageSize,
          offset: (page - 1) * pageSize,
          includeTotal: true,
        })
      : { data: [], nextCursor: null, total: 0 };
  const items = result.data;
  const hasMore = result.nextCursor !== null;
  const t = await getTranslations('overview');

  return (
    <section>
      <AutoRefresh />
      <p className="k-eyebrow">{"// "}{t('eyebrow')}</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-mono text-2xl font-bold sm:text-3xl">{t('title')}</h1>
        {subscriptions.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <ColumnsToggle cols={cols} sort={sort} activeSource={activeSource} tag={activeTag} q={q} />
            <SortToggle sort={sort} activeSource={activeSource} cols={cols} tag={activeTag} q={q} />
          </div>
        ) : null}
      </div>
      <form method="get" action={locale === 'en' ? '/' : `/${locale}`} className="mt-4 flex flex-wrap items-center gap-2">
        {activeSource ? <input type="hidden" name="source" value={activeSource} /> : null}
        {activeTag ? <input type="hidden" name="tag" value={activeTag} /> : null}
        {sort === 'asc' ? <input type="hidden" name="sort" value="asc" /> : null}
        {sort === 'relevance' && q ? <input type="hidden" name="sort" value="relevance" /> : null}
        <input type="hidden" name="cols" value={String(cols)} />
        <input
          type="search"
          name="q"
          defaultValue={q ?? ''}
          placeholder={t('searchPlaceholder')}
          maxLength={100}
          className="k-input w-64 max-w-full py-1.5 text-sm"
        />
        <button type="submit" className="k-btn px-3 py-1.5 text-sm">
          {t('searchSubmit')}
        </button>
        {q ? (
          <Link href={{ pathname: '/', query: { ...(activeSource ? { source: activeSource } : {}), ...(activeTag ? { tag: activeTag } : {}), ...(sort === 'asc' ? { sort: 'asc' as const } : sort === 'relevance' ? { sort: 'relevance' as const } : {}), cols: String(cols) } }} className="text-xs text-muted hover:text-text">
            {t('clearSearch')}
          </Link>
        ) : null}
      </form>
      <div className="mt-6">
        <Overview
          items={items}
          subscriptions={subscriptions}
          activeSource={activeSource}
          tag={activeTag}
          q={q}
          tags={availableTags}
          health={health}
          showTags={settings.showTags}
          sort={sort}
          cols={cols}
          page={page}
          hasMore={hasMore}
          total={result.total ?? 0}
          pageSize={pageSize}
        />
      </div>
    </section>
  );
}
