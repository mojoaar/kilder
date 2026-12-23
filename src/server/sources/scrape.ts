import { and, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { db } from '../db';
import { items, scrapeRuns, sources, type NewItem } from '../db/schema';
import { getSettings } from '../settings/service';
import { deleteMedia, saveThumbnail } from '../media/store';
import { enrichSourcePending } from './enrich';
import { fetchText } from './fetch';
import { ADAPTERS, getAdapter } from './registry';
import { rssFeedAdapter } from './adapters/rss-adapter';
import { pruneSource } from './retention';
import { canonicalizeUrl } from './url';
import { validateItems } from './validate';
import type { RawItem } from './types';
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

/** Shape returned by the item insert and read back for thumbnails/push. */
type InsertedItem = {
  id: string;
  sourceId: string;
  canonicalUrl: string;
  title: string;
  url: string;
  teaser: string | null;
  imageKey: string | null;
};

type RunOptions = {
  now?: Date;
  clock?: () => Date;
  fetcher?: typeof fetchText;
  afterInsert?: AfterInsert;
  enrichPending?: (sourceId: string) => Promise<void>;
  saveThumbnail?: typeof saveThumbnail;
  // Test seams so every pre-success failure stage can be forced to throw.
  insertItems?: (rows: NewItem[]) => Promise<InsertedItem[]>;
  prune?: typeof pruneSource;
  deleteMedia?: typeof deleteMedia;
  sendPush?: typeof sendPushToUsers;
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
  // Health mutation + history insert commit together, guarded by lastRunAt so a stale
  // completion (a newer run has since stamped the source) records nothing at all.
  const owned = await db.transaction(async (tx) => {
    const updated = await tx
      .update(sources)
      .set({
        lastError: message,
        consecutiveFailures: sql`${sources.consecutiveFailures} + 1`,
        updatedAt: finishedAt,
      })
      .where(and(eq(sources.id, sourceId), eq(sources.lastRunAt, startedAt)))
      .returning({ id: sources.id });
    if (updated.length === 0) return false;
    await tx.insert(scrapeRuns).values({
      sourceId,
      startedAt,
      finishedAt,
      status: 'failed',
      error: message,
      durationMs: Math.max(0, finishedAt.getTime() - startedAt.getTime()),
    });
    return true;
  });
  // Only notify a committed healthy→failing transition, and only after commit, so an alert
  // send failure can never change or duplicate the recorded outcome.
  if (owned && notify?.wasHealthy) {
    await notifySourceFailure(notify.sourceName, message, finishedAt).catch(() => undefined);
  }
  return { sourceId, status: 'failed', itemCount: 0, newCount: 0, error: message };
}

async function recordSuccess(
  sourceId: string,
  startedAt: Date,
  finishedAt: Date,
  itemCount: number,
  newCount: number,
): Promise<ScrapeResult> {
  const owned = await db.transaction(async (tx) => {
    const updated = await tx
      .update(sources)
      .set({
        lastOkAt: finishedAt,
        lastError: null,
        consecutiveFailures: 0,
        updatedAt: finishedAt,
      })
      .where(and(eq(sources.id, sourceId), eq(sources.lastRunAt, startedAt)))
      .returning({ id: sources.id });
    if (updated.length === 0) return false;
    await tx.insert(scrapeRuns).values({
      sourceId,
      startedAt,
      finishedAt,
      status: 'ok',
      itemCount,
      newCount,
      durationMs: Math.max(0, finishedAt.getTime() - startedAt.getTime()),
    });
    return true;
  });
  if (owned) {
    await db
      .delete(scrapeRuns)
      .where(
        and(
          eq(scrapeRuns.sourceId, sourceId),
          lt(scrapeRuns.startedAt, new Date(finishedAt.getTime() - RUN_RETENTION_DAYS * 86_400_000)),
        ),
      );
  }
  return { sourceId, status: 'ok', itemCount, newCount, error: null };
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

  // Entry invariants before ownership: a missing or disabled source is not an owned run and
  // records nothing.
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
  // Take ownership so a newer run can be detected by the stale guard at commit time.
  await db
    .update(sources)
    .set({ lastRunAt: startedAt, updatedAt: startedAt })
    .where(eq(sources.id, sourceId));
  const notify = { sourceName: source.name, wasHealthy: source.consecutiveFailures === 0 };

  let validated: RawItem[] = [];
  let inserted: InsertedItem[] = [];
  let finishedAt: Date | null = null;
  let failed: string | null = null;

  // One scoped try/catch owns every post-ownership pipeline stage. The terminal write below
  // sits outside it, so a failure of the write itself propagates once and is never re-recorded.
  try {
    const adapter =
      source.kind === 'rss'
        ? rssFeedAdapter({
            key: source.key,
            name: source.name,
            url: source.url,
            homeUrl: source.homeUrl ?? source.url,
          })
        : getAdapter(source.key);
    if (!adapter) throw new Error(`Unknown adapter: ${source.key}`);

    const { text, finalUrl } = await fetcher(adapter.url);
    validated = validateItems(adapter.parse(text), finalUrl || adapter.url);

    const rows: NewItem[] = validated.map((item) => ({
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
    inserted = opts.insertItems
      ? await opts.insertItems(rows)
      : await db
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

    if (inserted.length > 0) {
      try {
        const subscribers = await db
          .select({ userId: subscriptions.userId })
          .from(subscriptions)
          .where(and(eq(subscriptions.sourceId, sourceId), eq(subscriptions.pushEnabled, true)));
        const title = `${source.name}: ${inserted.length} new`;
        await (opts.sendPush ?? sendPushToUsers)(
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

    finishedAt = finish();
    const settings = await getSettings();
    const pruned = await (opts.prune ?? pruneSource)(
      sourceId,
      {
        retentionDays: source.retentionDays ?? settings.retentionDays,
        retentionMaxItems: source.retentionMaxItems ?? settings.retentionMaxItems,
      },
      finishedAt,
    );
    for (const key of pruned.imageKeys) await (opts.deleteMedia ?? deleteMedia)(key);
  } catch (error) {
    failed = error instanceof Error ? error.message : String(error);
  }

  const endedAt = finishedAt ?? finish();
  if (failed !== null) return recordFailure(sourceId, startedAt, failed, endedAt, notify);
  return recordSuccess(sourceId, startedAt, endedAt, validated.length, inserted.length);
}
