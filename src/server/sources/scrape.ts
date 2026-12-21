import { and, eq, lt, sql } from 'drizzle-orm';
import { db } from '../db';
import { items, scrapeRuns, sources } from '../db/schema';
import { getSettings } from '../settings/service';
import { deleteMedia } from '../media/store';
import { enrichItems } from './enrich';
import { fetchText } from './fetch';
import { ADAPTERS, getAdapter } from './registry';
import { pruneSource } from './retention';
import { canonicalizeUrl } from './url';
import { validateItems } from './validate';

export type ScrapeResult = {
  sourceId: string;
  status: 'ok' | 'failed';
  itemCount: number;
  newCount: number;
  error: string | null;
};

export type AfterInsert = (
  inserted: { id: string; url: string; teaser: string | null; imageKey: string | null }[],
) => Promise<void>;

type RunOptions = {
  now?: Date;
  fetcher?: typeof fetchText;
  afterInsert?: AfterInsert;
};

const RUN_RETENTION_DAYS = 30;

/** Ensures every adapter in the registry has a row in `sources`. */
export async function seedSources(): Promise<void> {
  for (const adapter of ADAPTERS) {
    await db
      .insert(sources)
      .values({ key: adapter.key, name: adapter.name, url: adapter.url })
      .onConflictDoNothing();
  }
}

async function recordFailure(
  sourceId: string,
  startedAt: Date,
  error: string,
  now: Date,
): Promise<ScrapeResult> {
  const message = error.slice(0, 500);
  await db
    .update(sources)
    .set({
      lastError: message,
      consecutiveFailures: sql`${sources.consecutiveFailures} + 1`,
      updatedAt: now,
    })
    .where(eq(sources.id, sourceId));
  await db.insert(scrapeRuns).values({
    sourceId,
    startedAt,
    finishedAt: now,
    status: 'failed',
    error: message,
    durationMs: Math.max(0, now.getTime() - startedAt.getTime()),
  });
  return { sourceId, status: 'failed', itemCount: 0, newCount: 0, error: message };
}

export async function runSource(sourceId: string, opts: RunOptions = {}): Promise<ScrapeResult> {
  const now = opts.now ?? new Date();
  const fetcher = opts.fetcher ?? fetchText;
  const startedAt = now;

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

  const adapter = getAdapter(source.key);
  if (!adapter) return recordFailure(sourceId, startedAt, `Unknown adapter: ${source.key}`, now);

  let validated;
  try {
    const { text } = await fetcher(adapter.url);
    validated = validateItems(adapter.parse(text), adapter.url);
  } catch (error) {
    return recordFailure(
      sourceId,
      startedAt,
      error instanceof Error ? error.message : String(error),
      now,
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
    firstSeenAt: now,
  }));

  const inserted = await db
    .insert(items)
    .values(rows)
    .onConflictDoNothing({ target: [items.sourceId, items.canonicalUrl] })
    .returning({
      id: items.id,
      url: items.url,
      teaser: items.teaser,
      imageKey: items.imageKey,
    });

  await db
    .update(sources)
    .set({
      lastOkAt: now,
      lastError: null,
      consecutiveFailures: 0,
      updatedAt: now,
    })
    .where(eq(sources.id, sourceId));
  await db.insert(scrapeRuns).values({
    sourceId,
    startedAt,
    finishedAt: now,
    status: 'ok',
    itemCount: validated.length,
    newCount: inserted.length,
    durationMs: Math.max(0, now.getTime() - startedAt.getTime()),
  });
  await db
    .delete(scrapeRuns)
    .where(
      and(
        eq(scrapeRuns.sourceId, sourceId),
        lt(scrapeRuns.startedAt, new Date(now.getTime() - RUN_RETENTION_DAYS * 86_400_000)),
      ),
    );

  const settings = await getSettings();
  const pruned = await pruneSource(
    sourceId,
    { retentionDays: settings.retentionDays, retentionMaxItems: settings.retentionMaxItems },
    now,
  );
  for (const key of pruned.imageKeys) await deleteMedia(key);

  const afterInsert = opts.afterInsert ?? enrichItems;
  if (inserted.length > 0) await afterInsert(inserted);

  return {
    sourceId,
    status: 'ok',
    itemCount: validated.length,
    newCount: inserted.length,
    error: null,
  };
}
