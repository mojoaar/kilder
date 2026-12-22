import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ColumnsToggle, Overview, SortToggle } from '@/components/news/overview';
import { AgentDemo } from '@/components/landing/agent-demo';
import { OverviewDemo } from '@/components/landing/overview-demo';
import { CodeBlock } from '@/components/docs/code-block';
import { ADAPTERS } from '@/server/sources/registry';
import { AutoRefresh } from '@/components/news/auto-refresh';
import { parseColumns } from '@/lib/layout';
import { Link } from '@/i18n/navigation';
import { LOCALES } from '@/i18n/routing';
import { buildPageMetadata } from '@/lib/seo';
import { getCurrentUser } from '@/server/auth/session';
import { listItems } from '@/server/items/service';
import { listSubscriptions, summarizeSubscriptionHealth } from '@/server/subscriptions/service';
import { getRequestSettings } from '@/server/settings/service';
import { feedUrls, getFeedToken } from '@/server/feeds/tokens';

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
  searchParams: Promise<{
    source?: string;
    tag?: string;
    q?: string;
    sort?: string;
    page?: string;
    cols?: string;
    state?: string;
  }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await getCurrentUser();

  if (!user) {
    const [t, nav, settings] = await Promise.all([
      getTranslations('landing'),
      getTranslations('nav'),
      getRequestSettings(),
    ]);
    const primaryHref = settings.registrationOpen ? '/signup' : '/login';
    const primaryLabel = settings.registrationOpen ? t('hero.ctaSignup') : nav('signIn');
    const works = t.raw('works.items') as string[];
    const featureKeys = ['sources', 'health', 'search', 'feeds', 'api', 'push'] as const;
    const stepKeys = ['pick', 'scrape', 'read', 'notify'] as const;
    const privacyPoints = t.raw('privacy.points') as string[];
    return (
      <div className="space-y-14">
        <section className="k-hero-glow relative -mx-4 -mt-8 px-4 pt-8 pb-2 sm:pt-14">
          <div className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr]">
            <div className="space-y-5">
              <p className="k-eyebrow">{"// "}{t('hero.eyebrow')}</p>
              <h1 className="max-w-2xl font-mono text-4xl leading-[1.08] font-bold tracking-tight sm:text-5xl">
                {t('hero.titleBefore')}{' '}
                <span className="text-accent">{t('hero.titleAccent')}</span>
              </h1>
              <p className="max-w-xl text-base leading-relaxed text-muted">{t('hero.lead')}</p>
              <div className="flex flex-wrap gap-2 font-mono text-[11px]">
                {(['selfHosted', 'container', 'protocols', 'push'] as const).map((key) => (
                  <span key={key} className="rounded-full border border-border bg-surface px-2.5 py-1 text-muted">
                    {t(`hero.${key}`)}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap gap-3 pt-1">
                <Link href={primaryHref} className="k-btn px-4 py-2 text-sm">
                  {primaryLabel}
                </Link>
                <Link href="/docs" target="_blank" rel="noopener noreferrer" className="k-btn-ghost px-4 py-2 text-sm">
                  {t('hero.ctaDocs')}
                </Link>
                <a
                  href="https://github.com/mojoaar/kilder"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="k-btn-ghost px-4 py-2 text-sm"
                >
                  GitHub ↗
                </a>
              </div>
            </div>
            <OverviewDemo />
          </div>

          <div className="mt-10 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border pt-4">
            <span className="k-eyebrow">{t('works.title')}</span>
            <div className="flex flex-wrap gap-1.5 font-mono text-[11px] text-muted">
              {works.map((item) => (
                <span key={item} className="rounded border border-border bg-surface px-2 py-0.5">
                  {item}
                </span>
              ))}
            </div>
          </div>
        </section>

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { value: String(ADAPTERS.length), label: t('stats.sources') },
            { value: '4', label: t('stats.ways') },
            { value: '1', label: t('stats.container') },
            { value: String(LOCALES.length), label: t('stats.languages') },
          ].map((stat) => (
            <div key={stat.label} className="k-card text-center sm:text-left">
              <div className="font-mono text-2xl font-bold text-accent">{stat.value}</div>
              <div className="mt-1 text-xs text-muted">{stat.label}</div>
            </div>
          ))}
        </section>

        <section className="k-card relative overflow-hidden p-6 sm:p-8">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-4 -bottom-8 font-mono text-7xl font-bold tracking-tighter text-accent/5 select-none sm:text-9xl"
          >
            kilder
          </span>
          <div className="relative max-w-2xl space-y-3">
            <p className="k-eyebrow">{t('why.eyebrow')}</p>
            <h2 className="font-mono text-2xl font-bold">{t('why.title')}</h2>
            <p className="text-sm leading-relaxed text-muted sm:text-base">{t('why.body')}</p>
          </div>
        </section>

        <section className="space-y-5">
          <div className="space-y-2">
            <h2 className="font-mono text-2xl font-bold">{t('features.title')}</h2>
            <p className="max-w-2xl text-sm text-muted">{t('features.lead')}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {featureKeys.map((key, index) => (
              <article key={key} className="k-card space-y-2">
                <span className="font-mono text-xs text-accent">{String(index + 1).padStart(2, '0')}</span>
                <h3 className="font-mono text-sm font-bold">{t(`features.${key}.title`)}</h3>
                <p className="text-sm leading-relaxed text-muted">{t(`features.${key}.body`)}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="space-y-5">
          <div className="space-y-2">
            <h2 className="font-mono text-2xl font-bold">{t('how.title')}</h2>
            <p className="max-w-2xl text-sm text-muted">{t('how.lead')}</p>
          </div>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {stepKeys.map((key, index) => (
              <li key={key} className="k-card space-y-2">
                <span className="font-mono text-xs text-accent">{String(index + 1).padStart(2, '0')}</span>
                <h3 className="font-mono text-sm font-bold">{t(`how.${key}.title`)}</h3>
                <p className="text-sm leading-relaxed text-muted">{t(`how.${key}.body`)}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="grid items-center gap-8 lg:grid-cols-2">
          <div className="space-y-3">
            <p className="k-eyebrow">{t('agent.eyebrow')}</p>
            <h2 className="font-mono text-2xl font-bold">{t('agent.title')}</h2>
            <p className="max-w-prose text-sm leading-relaxed text-muted sm:text-base">{t('agent.body')}</p>
            <div className="flex flex-wrap gap-4 text-sm">
              <Link href="/docs/mcp" target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
                {t('agent.mcpDocs')} ↗
              </Link>
              <Link href="/docs/api" target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
                {t('agent.apiDocs')} ↗
              </Link>
            </div>
          </div>
          <AgentDemo />
        </section>

        <section className="k-card grid gap-6 p-6 sm:p-8 md:grid-cols-2">
          <div className="space-y-3">
            <p className="k-eyebrow">{t('privacy.eyebrow')}</p>
            <h2 className="font-mono text-2xl font-bold">{t('privacy.title')}</h2>
            <p className="text-sm leading-relaxed text-muted">{t('privacy.body')}</p>
          </div>
          <ul className="space-y-2 text-sm text-muted">
            {privacyPoints.map((point) => (
              <li key={point} className="flex gap-2">
                <span aria-hidden="true" className="text-accent">✓</span>
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="k-card grid gap-6 p-6 sm:p-8 md:grid-cols-[1.1fr_1fr] md:items-center">
          <div className="space-y-4">
            <h2 className="font-mono text-2xl font-bold sm:text-3xl">{t('final.title')}</h2>
            <p className="max-w-prose text-sm leading-relaxed text-muted">{t('final.lead')}</p>
            <div className="flex flex-wrap gap-3">
              <Link href={primaryHref} className="k-btn px-4 py-2 text-sm">
                {primaryLabel}
              </Link>
              <Link href="/docs" target="_blank" rel="noopener noreferrer" className="k-btn-ghost px-4 py-2 text-sm">
                {t('hero.ctaDocs')}
              </Link>
            </div>
          </div>
          <div className="space-y-2">
            <p className="font-mono text-xs text-muted">{t('final.selfHost')}</p>
            <CodeBlock code={'cp .env.example .env\ndocker compose up -d'} language="bash" label="bash" />
            <a
              href="https://github.com/mojoaar/kilder"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block text-sm text-accent hover:underline"
            >
              {t('final.github')} ↗
            </a>
          </div>
        </section>
      </div>
    );
  }

  const { source, tag: rawTag, q: rawQ, sort: rawSort, page: rawPage, cols: rawCols, state: rawState } =
    await searchParams;
  const state = rawState === 'unread' ? 'unread' : rawState === 'saved' ? 'saved' : 'all';
  const q = rawQ?.trim().slice(0, 100) || undefined;
  const sort =
    rawSort === 'asc'
      ? 'asc'
      : rawSort === 'desc'
        ? 'desc'
        : rawSort === 'relevance' && q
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
    subscriptions.length > 0 || state === 'saved'
      ? await listItems({
          userId: user.id,
          sourceKey: activeSource,
          tag: activeTag,
          q,
          savedOnly: state === 'saved',
          unreadOnly: state === 'unread',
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
        {subscriptions.length > 0 || state === 'saved' ? (
          <div className="flex flex-wrap items-center gap-2">
            <ColumnsToggle cols={cols} sort={sort} activeSource={activeSource} tag={activeTag} q={q} state={state} />
            <SortToggle sort={sort} activeSource={activeSource} cols={cols} tag={activeTag} q={q} state={state} />
          </div>
        ) : null}
      </div>
      <form method="get" action={locale === 'en' ? '/' : `/${locale}`} className="mt-4 flex flex-wrap items-center gap-2">
        {activeSource ? <input type="hidden" name="source" value={activeSource} /> : null}
        {activeTag ? <input type="hidden" name="tag" value={activeTag} /> : null}
        {state !== 'all' ? <input type="hidden" name="state" value={state} /> : null}
        {sort === 'asc' ? <input type="hidden" name="sort" value="asc" /> : null}
        {sort === 'desc' && q ? <input type="hidden" name="sort" value="desc" /> : null}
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
          <Link
            href={{
              pathname: '/',
              query: {
                ...(activeSource ? { source: activeSource } : {}),
                ...(activeTag ? { tag: activeTag } : {}),
                ...(state !== 'all' ? { state } : {}),
                ...(sort === 'asc' ? { sort: 'asc' as const } : {}),
                cols: String(cols),
              },
            }}
            className="text-xs text-muted hover:text-text"
          >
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
          state={state}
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
