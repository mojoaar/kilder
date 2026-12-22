import { and, asc, count, desc, eq, isNull, lt, or } from 'drizzle-orm';
import { db } from '../db';
import { items, scrapeRuns, sources } from '../db/schema';
import { getSettings } from '../settings/service';

/** Enabled sources that have never run or whose last run is older than the interval. */
export async function dueSourceIds(now: Date, intervalMinutes: number): Promise<string[]> {
  const cutoff = new Date(now.getTime() - intervalMinutes * 60_000);
  const rows = await db
    .select({ id: sources.id })
    .from(sources)
    .where(
      and(eq(sources.enabled, true), or(isNull(sources.lastRunAt), lt(sources.lastRunAt, cutoff))),
    );
  return rows.map((row) => row.id);
}

/** A source is stale when it has had no successful run for three scrape intervals. */
export function isSourceStale(
  source: { lastOkAt: Date | null; createdAt: Date },
  intervalMinutes: number,
  now: Date = new Date(),
): boolean {
  const windowMs = intervalMinutes * 3 * 60_000;
  const since = source.lastOkAt ?? source.createdAt;
  return now.getTime() - since.getTime() > windowMs;
}

export type SourceHealthView = {
  id: string;
  key: string;
  name: string;
  url: string;
  kind: 'builtin' | 'rss';
  homeUrl: string | null;
  retentionDays: number | null;
  retentionMaxItems: number | null;
  enabled: boolean;
  lastRunAt: Date | null;
  lastOkAt: Date | null;
  lastError: string | null;
  consecutiveFailures: number;
  itemCount: number;
  stale: boolean;
  status: 'ok' | 'failing' | 'stale' | 'pending';
};

/** Sources joined with their item counts and a derived health status for /admin. */
export async function listSourcesWithHealth(now: Date = new Date()): Promise<SourceHealthView[]> {
  const [settings, rows] = await Promise.all([
    getSettings(),
    db
      .select({
        id: sources.id,
        key: sources.key,
        name: sources.name,
        url: sources.url,
        kind: sources.kind,
        homeUrl: sources.homeUrl,
        retentionDays: sources.retentionDays,
        retentionMaxItems: sources.retentionMaxItems,
        enabled: sources.enabled,
        lastRunAt: sources.lastRunAt,
        lastOkAt: sources.lastOkAt,
        lastError: sources.lastError,
        consecutiveFailures: sources.consecutiveFailures,
        createdAt: sources.createdAt,
        itemCount: count(items.id),
      })
      .from(sources)
      .leftJoin(items, eq(items.sourceId, sources.id))
      .groupBy(sources.id)
      .orderBy(asc(sources.name)),
  ]);
  return rows.map(({ createdAt, itemCount, ...row }) => {
    const stale = isSourceStale({ lastOkAt: row.lastOkAt, createdAt }, settings.scrapeIntervalMinutes, now);
    const status: SourceHealthView['status'] =
      row.consecutiveFailures > 0
        ? 'failing'
        : stale
          ? 'stale'
          : row.lastRunAt === null && row.lastOkAt === null
            ? 'pending'
            : 'ok';
    return { ...row, itemCount: Number(itemCount), stale, status };
  });
}

export async function listRecentRuns(limit = 20, status?: 'ok' | 'failed') {
  return db
    .select({
      id: scrapeRuns.id,
      sourceKey: sources.key,
      sourceName: sources.name,
      status: scrapeRuns.status,
      itemCount: scrapeRuns.itemCount,
      newCount: scrapeRuns.newCount,
      error: scrapeRuns.error,
      startedAt: scrapeRuns.startedAt,
      durationMs: scrapeRuns.durationMs,
    })
    .from(scrapeRuns)
    .innerJoin(sources, eq(sources.id, scrapeRuns.sourceId))
    .where(status ? eq(scrapeRuns.status, status) : undefined)
    .orderBy(desc(scrapeRuns.startedAt))
    .limit(limit);
}
