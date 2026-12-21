import { and, eq, isNull, lt, or } from 'drizzle-orm';
import { db } from '../db';
import { sources } from '../db/schema';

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
