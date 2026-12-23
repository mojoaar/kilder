import { and, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { db } from '../db';
import { items, scrapeRuns, sources } from '../db/schema';
import { getSettings } from '../settings/service';
import { deleteMedia, saveThumbnail } from '../media/store';
import { enrichSourcePending } from './enrich';
import { fetchText } from './fetch';
import { ADAPTERS, getAdapter } from './registry';
import { rssFeedAdapter } from './adapters/rss-adapter';
import { pruneSource } from './retention';
import { canonicalizeUrl } from './url';
import { validateItems } from './validate';
import { notifySourceFailure } from './alerts';
import { sendPushToUsers } from '../push/send';
import { subscriptions } from '../db/schema';
import { getEnv } from '../env';
import { withDbLock } from '../db/locks';

export type ScrapeResult = {
  sourceId: string;
  status: 'ok' | 'failed' | 'skipped';
  itemCount: number;
  newCount: number;
  error: string | null;
};

export type AfterInsert = (
  inserted: {
    id: string;
    sourceId?: string;
    url: string;
    canonicalUrl?: string;
    title?: string;
    teaser: string | null;
    imageKey: string | null;
  }[],
) => Promise<void>;

type RunOptions = {
  now?: Date;
  clock?: () => Date;
  fetcher?: typeof fetchText;
  afterInsert?: AfterInsert;
  enrichPending?: (sourceId: string) => Promise<void>;
  saveThumbnail?: typeof saveThumbnail;
};

const RUN_RETENTION_DAYS = 30;

/** Ensures every adapter in the registry has a row in `sources`. */
export async function seedSources(): Promise<void> {
  for (const adapter of ADAPTERS) {
    await db
      .insert(sources)
      .values({ key: adapter.key, name: adapter.name, url: adapter.homeUrl ?? adapter.url, kind: 'builtin', homeUrl: adapter.homeUrl ?? adapter.url })
      .onConflictDoUpdate({
        target: sources.key,
        set: { name: adapter.name, url: adapter.homeUrl ?? adapter.url, homeUrl: adapter.homeUrl ?? adapter.url, updatedAt: new Date() },
      });
  }
}

async function recordFailure(
  sourceId: string,
  startedAt: Date,
  error: string,
  finishedAt: Date,
  notify?: { sourceName: string; wasHealthy: boolean },
): Promise<ScrapeResult> {
  const message = error.slice(0, 500);
  // Guarded by lastRunAt so an older run's terminal failure never overwrites health owned
  // by a newer run that has since stamped the source.
  const updated = await db
    .update(sources)
    .set({
      lastError: message,
      consecutiveFailures: sql`${sources.consecutiveFailures} + 1`,
      updatedAt: finishedAt,
    })
    .where(and(eq(sources.id, sourceId), eq(sources.lastRunAt, startedAt)))
    .returning({ id: sources.id });
  await db.insert(scrapeRuns).values({
    sourceId,
    startedAt,
    finishedAt,
    status: 'failed',
    error: message,
    durationMs: Math.max(0, finishedAt.getTime() - startedAt.getTime()),
  });
  // Only notify when this run still owns the source's health; a stale completion must not
  // emit a false healthy-to-failing transition.
  if (notify?.wasHealthy && updated.length > 0) {
    await notifySourceFailure(notify.sourceName, message, finishedAt).catch(() => undefined);
  }
  return { sourceId, status: 'failed', itemCount: 0, newCount: 0, error: message };
}

export const THUMBNAIL_CONCURRENCY = 4;
const inFlightRuns = new Map<string, Promise<ScrapeResult>>();

export function runSource(sourceId: string, opts: RunOptions = {}): Promise<ScrapeResult> {
  const existing = inFlightRuns.get(sourceId);
  if (existing) return existing;
  const run = runSourceOnce(sourceId, opts).finally(() => {
    if (inFlightRuns.get(sourceId) === run) inFlightRuns.delete(sourceId);
  });
  inFlightRuns.set(sourceId, run);
  return run;
}

function skippedResult(sourceId: string): ScrapeResult {
  return { sourceId, status: 'skipped', itemCount: 0, newCount: 0, error: 'already running' };
}

async function runSourceOnce(sourceId: string, opts: RunOptions = {}): Promise<ScrapeResult> {
  // Cross-process ownership: another web/worker process may already be scraping this source.
  // Fail fast (wait: false) and report a skipped run without touching the source.
  const result = await withDbLock(`scrape:${sourceId}`, () => runSourceOwned(sourceId, opts), {
    wait: false,
  });
  if (!result.acquired) return skippedResult(sourceId);
  return result.value;
}

async function runSourceOwned(sourceId: string, opts: RunOptions = {}): Promise<ScrapeResult> {
  const clock = opts.clock ?? (() => new Date());
  const startedAt = opts.now ?? clock();
  const finish = () => (opts.clock ? opts.clock() : (opts.now ?? new Date()));
  const fetcher = opts.fetcher ?? fetchText;

  const [source] = await db.select().from(sources).where(eq(sources.id, sourceId));
  if (!source || !source.enabled) {
    return {
      sourceId,
      status: 'failed',
      itemCount: 0,
      newCount: 0,
      error: 'source not found or disabled',
    };
  }
  await db
    .update(sources)
    .set({ lastRunAt: startedAt, updatedAt: startedAt })
    .where(eq(sources.id, sourceId));

  const adapter =
    source.kind === 'rss'
      ? rssFeedAdapter({
          key: source.key,
          name: source.name,
          url: source.url,
          homeUrl: source.homeUrl ?? source.url,
        })
      : getAdapter(source.key);
  const notify = { sourceName: source.name, wasHealthy: source.consecutiveFailures === 0 };
  if (!adapter) return recordFailure(sourceId, startedAt, `Unknown adapter: ${source.key}`, finish(), notify);

  let validated;
  try {
    const { text, finalUrl } = await fetcher(adapter.url);
    validated = validateItems(adapter.parse(text), finalUrl || adapter.url);
  } catch (error) {
    return recordFailure(
      sourceId,
      startedAt,
      error instanceof Error ? error.message : String(error),
      finish(),
      notify,
    );
  }

  const rows = validated.map((item) => ({
    sourceId,
    title: item.title,
    url: item.url,
    canonicalUrl: canonicalizeUrl(item.url),
    section: item.section ?? null,
    publishedAt: item.publishedAt instanceof Date ? item.publishedAt : null,
    teaser: item.teaser ?? null,
    imageKey: null,
    firstSeenAt: startedAt,
  }));

  const inserted = await db
    .insert(items)
    .values(rows)
    .onConflictDoNothing({ target: [items.sourceId, items.canonicalUrl] })
    .returning({
      id: items.id,
      sourceId: items.sourceId,
      canonicalUrl: items.canonicalUrl,
      title: items.title,
      url: items.url,
      teaser: items.teaser,
      imageKey: items.imageKey,
    });

  // Adapter-provided images (e.g. RSS enclosures) skip the article-page fetch.
  const imageByCanonical = new Map<string, string>();
  for (const item of validated) {
    const canonical = canonicalizeUrl(item.url);
    if (item.imageUrl && !imageByCanonical.has(canonical)) imageByCanonical.set(canonical, item.imageUrl);
  }
  if (imageByCanonical.size > 0) {
    // Also retry existing same-source items that still lack an image (a transient save
    // failure leaves image_key null for the next run); existing images are never overwritten.
    const existing = await db
      .select({
        id: items.id,
        sourceId: items.sourceId,
        canonicalUrl: items.canonicalUrl,
        title: items.title,
        url: items.url,
        teaser: items.teaser,
        imageKey: items.imageKey,
      })
      .from(items)
      .where(
        and(
          eq(items.sourceId, sourceId),
          isNull(items.imageKey),
          inArray(items.canonicalUrl, [...imageByCanonical.keys()]),
        ),
      );
    const insertedIds = new Set(inserted.map((row) => row.id));
    const candidates = inserted.concat(existing.filter((row) => !insertedIds.has(row.id)));
    const saver = opts.saveThumbnail ?? saveThumbnail;
    let nextThumb = 0;
    const thumbWorker = async () => {
      while (nextThumb < candidates.length) {
        const row = candidates[nextThumb++]!;
        const imageUrl = imageByCanonical.get(row.canonicalUrl);
        if (!imageUrl) continue;
        const key = await saver(row.id, imageUrl);
        if (!key) continue;
        await db.update(items).set({ imageKey: key }).where(eq(items.id, row.id));
        row.imageKey = key;
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(THUMBNAIL_CONCURRENCY, candidates.length) }, () => thumbWorker()),
    );
  }

  const finishedAt = finish();
  await db
    .update(sources)
    .set({
      lastOkAt: finishedAt,
      lastError: null,
      consecutiveFailures: 0,
      updatedAt: finishedAt,
    })
    .where(and(eq(sources.id, sourceId), eq(sources.lastRunAt, startedAt)));
  await db.insert(scrapeRuns).values({
    sourceId,
    startedAt,
    finishedAt,
    status: 'ok',
    itemCount: validated.length,
    newCount: inserted.length,
    durationMs: Math.max(0, finishedAt.getTime() - startedAt.getTime()),
  });
  await db
    .delete(scrapeRuns)
    .where(
      and(
        eq(scrapeRuns.sourceId, sourceId),
        lt(scrapeRuns.startedAt, new Date(finishedAt.getTime() - RUN_RETENTION_DAYS * 86_400_000)),
      ),
    );

  if (inserted.length > 0) {
    try {
      const subscribers = await db
        .select({ userId: subscriptions.userId })
        .from(subscriptions)
        .where(and(eq(subscriptions.sourceId, sourceId), eq(subscriptions.pushEnabled, true)));
      const title = `${source.name}: ${inserted.length} new`;
      await sendPushToUsers(
        subscribers.map((s) => s.userId),
        {
          title,
          body: inserted[0]!.title,
          url: `${getEnv().APP_URL.replace(/\/+$/, '')}/?source=${source.key}`,
          tag: `source-${source.key}`,
        },
      ).catch(() => 0);
    } catch {
      // push is best effort
    }
  }

  // Enrich before pruning so newly saved thumbnails are seen and deleted with pruned items.
  if (opts.afterInsert) {
    if (inserted.length > 0) await opts.afterInsert(inserted);
  } else {
    // Default path also backfills older items that still lack a teaser or thumbnail.
    await (opts.enrichPending ?? enrichSourcePending)(sourceId);
  }

  const settings = await getSettings();
  const pruned = await pruneSource(
    sourceId,
    {
      retentionDays: source.retentionDays ?? settings.retentionDays,
      retentionMaxItems: source.retentionMaxItems ?? settings.retentionMaxItems,
    },
    finishedAt,
  );
  for (const key of pruned.imageKeys) await deleteMedia(key);

  return {
    sourceId,
    status: 'ok',
    itemCount: validated.length,
    newCount: inserted.length,
    error: null,
  };
}
