import * as cheerio from 'cheerio';
import { and, eq, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import { db } from '../db';
import { items as itemsTable, userItemStates } from '../db/schema';
import { mediaExists, saveThumbnail } from '../media/store';
import { fetchText } from './fetch';
import { cleanText } from './validate';
import { canonicalizeUrl } from './url';
import { assertSafeMarkup } from './markup';
import { deleteMedia } from '../media/store';

/** Pulls teaser and thumbnail candidates from an article page's meta tags. */
export function extractMetadata(
  html: string,
  baseUrl: string,
): { teaser: string | null; imageUrl: string | null; publishedAt: Date | null } {
  const $ = cheerio.load(html);
  assertSafeMarkup($._root);
  const publishedRaw =
    $('meta[property="article:published_time"]').attr('content') ??
    $('meta[name="article:published_time"]').attr('content') ??
    $('meta[property="og:article:published_time"]').attr('content') ??
    '';
  let publishedAt: Date | null = null;
  if (publishedRaw) {
    const parsed = new Date(publishedRaw);
    if (!Number.isNaN(parsed.getTime())) publishedAt = parsed;
  }
  if (!publishedAt) {
    const match = html.match(/"datePublished"\s*:\s*"([^"]+)"/);
    if (match) {
      const parsed = new Date(match[1]!);
      if (!Number.isNaN(parsed.getTime())) publishedAt = parsed;
    }
  }
  const description =
    $('meta[property="og:description"]').attr('content') ??
    $('meta[name="description"]').attr('content') ??
    '';
  let rawImage =
    $('meta[property="og:image"]').attr('content') ??
    $('meta[name="twitter:image"]').attr('content') ??
    '';
  if (!rawImage) {
    const findImage = (container: ReturnType<typeof $>) => {
      let found = '';
      container.find('img').each((_, el) => {
        if (found) return false;
        const $el = $(el);
        const src = $el.attr('src') ?? $el.attr('data-src') ?? '';
        if (!src || src.startsWith('data:')) return;
        const width = Number($el.attr('width'));
        if (Number.isFinite(width) && width > 0 && width < 300) return;
        const hint = `${src} ${$el.attr('alt') ?? ''} ${$el.attr('class') ?? ''}`.toLowerCase();
        if (/logo|icon|sprite|pixel|avatar|fallback|placeholder/.test(hint)) return;
        if (/\.svg(\?|$)/.test(src)) return;
        found = src;
        return false;
      });
      return found;
    };
    const ogTitle = $('meta[property="og:title"]').attr('content')?.replace(/\s+/g, ' ').trim() ?? '';
    let scoped: ReturnType<typeof $> | null = null;
    if (ogTitle) {
      $('article').each((_, el) => {
        if (scoped) return false;
        const article = $(el);
        const heading = article.find('h1, h2').first().text().replace(/\s+/g, ' ').trim();
        if (heading && (heading === ogTitle || ogTitle.endsWith(heading) || ogTitle.startsWith(heading))) {
          scoped = article;
          return false;
        }
      });
    }
    rawImage = scoped ? findImage(scoped) : findImage($.root());
  }

  let imageUrl: string | null = null;
  if (rawImage) {
    try {
      const url = new URL(rawImage, baseUrl);
      if (url.protocol === 'http:' || url.protocol === 'https:') imageUrl = url.toString();
    } catch {
      imageUrl = null;
    }
  }
  return { teaser: cleanText(description, 500) || null, imageUrl, publishedAt };
}

export type EnrichableItem = {
  id: string;
  sourceId?: string;
  url: string;
  canonicalUrl?: string;
  title?: string;
  teaser: string | null;
  imageKey: string | null;
  publishedAt?: Date | null;
};

/**
 * Best-effort enrichment of newly scraped items: fetch the article page for its
 * og:description/og:image and store a thumbnail. Missing data is not a failure.
 */
const BING_FALLBACK_HOSTS = ['reuters.com', 'apnews.com'];

function isBlockedArticleHost(url: string): boolean {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return BING_FALLBACK_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
  } catch {
    return false;
  }
}

async function findBingImage(
  fetcher: typeof fetchText,
  title: string,
  host: string,
): Promise<string | null> {
  try {
    const query = encodeURIComponent(`"${title}"`);
    const { text } = await fetcher(
      `https://www.bing.com/news/search?q=${query}&format=RSS&mkt=en-US&setlang=en-US&cc=US`,
    );
    const $ = cheerio.load(text, { xmlMode: true });
    assertSafeMarkup($._root);
    let found: string | null = null;
    $('item').each((_, el) => {
      if (found) return false;
      const item = $(el);
      const rawLink = item.find('link').first().text().trim();
      const itemTitle = item.find('title').first().text().replace(/\s+/g, ' ').trim().toLowerCase();
      let hostMatches = false;
      try {
        const parsed = new URL(rawLink);
        const linkUrl = parsed.searchParams.get('url') ?? rawLink;
        const linkHost = new URL(linkUrl).hostname.replace(/^www\./, '');
        hostMatches = linkHost === host || linkHost.endsWith(`.${host}`);
      } catch {
        hostMatches = false;
      }
      // Bing often syndicates Reuters/AP stories to other outlets, so an exact title match also counts.
      if (!hostMatches && itemTitle !== title.replace(/\s+/g, ' ').trim().toLowerCase()) return;
      let image = '';
      item.find('*').each((__, node) => {
        if (image) return false;
        const tag = (node as { name?: string }).name?.toLowerCase() ?? '';
        if (tag === 'news:image') image = $(node).text().trim();
      });
      if (image.startsWith('http://') || image.startsWith('https://')) {
        found = image.replace(/^http:\/\//, 'https://');
      }
      return false;
    });
    return found;
  } catch {
    return null;
  }
}

export type EnrichOptions = {
  limit?: number;
  concurrency?: number;
  fetcher?: typeof fetchText;
  save?: typeof saveThumbnail;
};

export const ENRICH_LIMIT = 60;
export const ENRICH_CONCURRENCY = 4;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Moves per-user saved/read state from a duplicate item onto the surviving canonical
 * item it redirects to, before the duplicate is deleted. Each field keeps its earliest
 * non-null timestamp: `least` is monotonic and order-independent, so merging several
 * duplicates in any order cannot lose a timestamp that arrived earlier.
 */
async function mergeItemState(tx: Tx, fromItemId: string, toItemId: string): Promise<void> {
  const states = await tx
    .select({ userId: userItemStates.userId, savedAt: userItemStates.savedAt, readAt: userItemStates.readAt })
    .from(userItemStates)
    .where(
      and(
        eq(userItemStates.itemId, fromItemId),
        or(isNotNull(userItemStates.savedAt), isNotNull(userItemStates.readAt)),
      ),
    );
  if (states.length === 0) return;
  await tx
    .insert(userItemStates)
    .values(
      states.map((s) => ({
        userId: s.userId,
        itemId: toItemId,
        savedAt: s.savedAt,
        readAt: s.readAt,
      })),
    )
    .onConflictDoUpdate({
      target: [userItemStates.userId, userItemStates.itemId],
      set: {
        savedAt: sql`least(coalesce(${userItemStates.savedAt}, excluded.saved_at), coalesce(excluded.saved_at, ${userItemStates.savedAt}))`,
        readAt: sql`least(coalesce(${userItemStates.readAt}, excluded.read_at), coalesce(excluded.read_at, ${userItemStates.readAt}))`,
      },
    });
}

export async function enrichItems(items: EnrichableItem[], opts: EnrichOptions = {}): Promise<void> {
  const limit = opts.limit ?? ENRICH_LIMIT;
  const concurrency = Math.max(1, opts.concurrency ?? ENRICH_CONCURRENCY);
  const fetcher = opts.fetcher ?? fetchText;
  const save = opts.save ?? saveThumbnail;
  const pending = items
    .filter(
      (item) =>
        !item.teaser ||
        !item.imageKey ||
        (item.publishedAt !== undefined &&
          item.publishedAt !== null &&
          item.publishedAt.getUTCHours() === 12 &&
          item.publishedAt.getUTCMinutes() === 0 &&
          item.publishedAt.getUTCSeconds() === 0 &&
          item.publishedAt.getUTCMilliseconds() === 0),
    )
    .slice(0, limit);

  let next = 0;
  const worker = async () => {
    while (next < pending.length) {
      const item = pending[next++]!;
      try {
        let meta: { teaser: string | null; imageUrl: string | null; publishedAt: Date | null } = {
          teaser: null,
          imageUrl: null,
          publishedAt: null,
        };
        let finalUrl = item.url;
        try {
          const fetched = await fetcher(item.url);
          finalUrl = fetched.finalUrl || item.url;
          meta = extractMetadata(fetched.text, finalUrl);
        } catch {
          // article page blocked or unreachable; try the Bing News image lookup below
        }
        if (!item.imageKey && !meta.imageUrl && item.title && isBlockedArticleHost(item.url)) {
          const host = new URL(item.url).hostname.replace(/^www\./, '');
          const fallback = await findBingImage(fetcher, item.title, host);
          if (fallback) meta.imageUrl = fallback;
        }
        const updates: {
          teaser?: string;
          imageKey?: string;
          publishedAt?: Date;
          url?: string;
          canonicalUrl?: string;
        } = {};
        // A redirect can reveal the canonical article (publisher updated the slug); merge duplicates.
        if (item.sourceId && finalUrl && canonicalizeUrl(finalUrl) !== (item.canonicalUrl ?? canonicalizeUrl(item.url))) {
          const nextCanonical = canonicalizeUrl(finalUrl);
          const sourceId = item.sourceId;
          const merged = await db.transaction(async (tx) => {
            const [other] = await tx
              .select({ id: itemsTable.id })
              .from(itemsTable)
              .where(
                and(
                  eq(itemsTable.sourceId, sourceId),
                  eq(itemsTable.canonicalUrl, nextCanonical),
                  ne(itemsTable.id, item.id),
                ),
              )
              .limit(1);
            if (!other) return false;
            // Lock BOTH the duplicate and its survivor FOR UPDATE in ascending id order
            // before reading state. A two-hop chain (A→B, B→C) must serialize on B: the
            // A→B merge holds B while upserting A's state into it, and the B→C merge waits
            // on B, then re-reads B including A's merged state. Ascending order matches
            // setItemState/markItemsRead's canonical-group locks, so this cannot deadlock.
            // If either row is already gone, skip without resurrecting anything.
            const locked = await tx
              .select({ id: itemsTable.id })
              .from(itemsTable)
              .where(inArray(itemsTable.id, [item.id, other.id]))
              .orderBy(itemsTable.id)
              .for('update');
            if (locked.length !== 2) return false;
            await mergeItemState(tx, item.id, other.id);
            await tx.delete(itemsTable).where(eq(itemsTable.id, item.id));
            return true;
          });
          if (merged) {
            // Clean the duplicate's media only after the DB outcome is committed; deleteMedia is best-effort.
            if (item.imageKey) await deleteMedia(item.imageKey);
            continue;
          }
          updates.url = finalUrl;
          updates.canonicalUrl = nextCanonical;
        }
        if (!item.teaser && meta.teaser) updates.teaser = meta.teaser;
        if (!item.imageKey && meta.imageUrl) {
          const key = await save(item.id, meta.imageUrl);
          if (key) updates.imageKey = key;
        }
        if (meta.publishedAt && (!item.publishedAt || Math.abs(meta.publishedAt.getTime() - item.publishedAt.getTime()) > 60_000)) {
          updates.publishedAt = meta.publishedAt;
        }
        if (Object.keys(updates).length > 0) {
          await db.update(itemsTable).set(updates).where(eq(itemsTable.id, item.id));
        }
      } catch {
        // enrichment is best effort; the item stays without teaser/thumbnail
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, pending.length) }, worker));
}

/** Re-enriches the source's newest items that lack a teaser or a thumbnail, including missing files. */
export async function enrichSourcePending(sourceId: string, opts: EnrichOptions = {}): Promise<void> {
  const limit = opts.limit ?? ENRICH_LIMIT;
  const columns = {
    id: itemsTable.id,
    sourceId: itemsTable.sourceId,
    url: itemsTable.url,
    canonicalUrl: itemsTable.canonicalUrl,
    title: itemsTable.title,
    teaser: itemsTable.teaser,
    imageKey: itemsTable.imageKey,
    publishedAt: itemsTable.publishedAt,
  };
  // Date-only placeholder timestamps (exactly 12:00 UTC from slug parsers) are refreshed from the article page.
  const dateOnlyPlaceholder = sql`(date_part('hour', ${itemsTable.publishedAt} at time zone 'UTC') = 12 and date_part('minute', ${itemsTable.publishedAt} at time zone 'UTC') = 0 and date_part('second', ${itemsTable.publishedAt} at time zone 'UTC') = 0)`;
  // Fair order: never-attempted items first (NULLS FIRST), then the oldest previous attempt,
  // then newest-seen, then id — a newer permanently-failing item cannot starve older or
  // never-attempted items.
  const fairOrder = [
    sql`${itemsTable.enrichmentAttemptedAt} asc nulls first`,
    sql`${itemsTable.firstSeenAt} desc`,
    sql`${itemsTable.id} asc`,
  ];
  const incomplete = await db
    .select(columns)
    .from(itemsTable)
    .where(
      and(
        eq(itemsTable.sourceId, sourceId),
        or(isNull(itemsTable.teaser), isNull(itemsTable.imageKey), dateOnlyPlaceholder),
      ),
    )
    .orderBy(...fairOrder)
    .limit(limit);
  // Items referencing a thumbnail file that no longer exists are treated as missing the image.
  const withImage = await db
    .select(columns)
    .from(itemsTable)
    .where(and(eq(itemsTable.sourceId, sourceId), isNotNull(itemsTable.imageKey)))
    .orderBy(...fairOrder)
    .limit(limit);
  const dangling: EnrichableItem[] = [];
  if (incomplete.length < limit) {
    for (const row of withImage) {
      if (incomplete.length + dangling.length >= limit) break;
      if (row.imageKey && !(await mediaExists(row.imageKey))) dangling.push({ ...row, imageKey: null });
    }
  }
  // Deduplicate by id so an item missing both its teaser and its thumbnail file is queued once;
  // the dangling (missing-file) form wins so that single pass backfills both the teaser and the image.
  const danglingIds = new Set(dangling.map((row) => row.id));
  const seen = new Set<string>();
  const candidates: EnrichableItem[] = [];
  for (const item of [...incomplete, ...dangling]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    candidates.push(danglingIds.has(item.id) ? { ...item, imageKey: null } : item);
    if (candidates.length >= limit) break;
  }
  // Record one attempt for every unique selected candidate up front, before any fetch or
  // merge, so a later network/parse/save failure or a duplicate-merge skip still counts and
  // never-attempted candidates (null attempted_at) sort ahead of retried ones next pass.
  if (candidates.length > 0) {
    await db
      .update(itemsTable)
      .set({
        enrichmentAttemptedAt: sql`now()`,
        enrichmentAttemptCount: sql`${itemsTable.enrichmentAttemptCount} + 1`,
      })
      .where(inArray(itemsTable.id, candidates.map((item) => item.id)));
  }
  await enrichItems(candidates, { ...opts, limit });
}
