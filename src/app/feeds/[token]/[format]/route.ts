import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { DEFAULT_LOCALE, isLocale } from '@/i18n/routing';
import { db } from '@/server/db';
import { user } from '@/server/db/schema';
import { getEnv } from '@/server/env';
import { renderAtom, renderRss } from '@/server/feeds/render';
import { resolveFeedToken } from '@/server/feeds/tokens';
import { listFeedItems } from '@/server/items/service';
import { getSettings } from '@/server/settings/service';

export const dynamic = 'force-dynamic';

const feedFilterSchema = z.object({
  source: z.string().trim().max(50).optional(),
  tag: z.string().trim().max(50).optional(),
  q: z.string().trim().max(100).optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string; format: string }> },
) {
  const { token, format } = await context.params;
  if (format !== 'rss.xml' && format !== 'atom.xml') {
    return new Response('Not found', { status: 404 });
  }
  const userId = await resolveFeedToken(token);
  if (!userId) return new Response('Not found', { status: 404 });

  const url = new URL(request.url);
  const parsed = feedFilterSchema.safeParse({
    source: url.searchParams.get('source') ?? undefined,
    tag: url.searchParams.get('tag') ?? undefined,
    q: url.searchParams.get('q') ?? undefined,
  });
  if (!parsed.success) {
    return new Response('Invalid filter parameters', { status: 400 });
  }
  const sourceKey = parsed.data.source || undefined;
  const tag = parsed.data.tag || undefined;
  const q = parsed.data.q || undefined;
  const filterQuery = new URLSearchParams();
  if (sourceKey) filterQuery.set('source', sourceKey);
  if (tag) filterQuery.set('tag', tag);
  if (q) filterQuery.set('q', q);
  const queryString = filterQuery.toString() || undefined;
  const filterLabel =
    [sourceKey, tag ? `#${tag}` : null, q ? `"${q}"` : null].filter(Boolean).join(' · ') ||
    undefined;

  const [settings, rows] = await Promise.all([
    getSettings(),
    db.select({ locale: user.locale }).from(user).where(eq(user.id, userId)).limit(1),
  ]);
  const items = await listFeedItems(userId, settings.feedMaxItems, { sourceKey, tag, q });
  const storedLocale = rows[0]?.locale;
  const locale = storedLocale && isLocale(storedLocale) ? storedLocale : DEFAULT_LOCALE;

  const now = items.reduce((latest, item) => {
    const seenAt = new Date(item.firstSeenAt);
    return seenAt > latest ? seenAt : latest;
  }, new Date(0));

  const options = {
    token,
    siteUrl: getEnv().APP_URL,
    siteName: settings.siteName,
    locale,
    items,
    now,
    maxItems: settings.feedMaxItems,
    queryString,
    filterLabel,
  };
  const isRss = format === 'rss.xml';
  const body = isRss ? await renderRss(options) : await renderAtom(options);
  const etag = `"${createHash('sha256').update(body).digest('hex')}"`;
  const cacheHeaders = { 'Cache-Control': 'private, max-age=300', ETag: etag };
  if (request.headers.get('if-none-match') === etag) {
    return new Response(null, { status: 304, headers: cacheHeaders });
  }
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': isRss
        ? 'application/rss+xml; charset=utf-8'
        : 'application/atom+xml; charset=utf-8',
      ...cacheHeaders,
    },
  });
}
