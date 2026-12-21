import { and, count, eq, gte } from 'drizzle-orm';
import { db } from '../db';
import { user } from '../db/auth-schema';
import { items, scrapeRuns, sources } from '../db/schema';

export type AdminStats = {
  users: number;
  admins: number;
  sources: number;
  enabledSources: number;
  items: number;
  itemsLast24h: number;
  runsLast24h: { ok: number; failed: number };
};

export async function getAdminStats(now: Date = new Date()): Promise<AdminStats> {
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const num = (rows: { value: number | string }[]) => Number(rows[0]?.value ?? 0);
  const [users, admins, allSources, enabled, allItems, recentItems, runRows] = await Promise.all([
    db.select({ value: count() }).from(user),
    db.select({ value: count() }).from(user).where(eq(user.role, 'admin')),
    db.select({ value: count() }).from(sources),
    db.select({ value: count() }).from(sources).where(eq(sources.enabled, true)),
    db.select({ value: count() }).from(items),
    db.select({ value: count() }).from(items).where(gte(items.firstSeenAt, cutoff)),
    db
      .select({ status: scrapeRuns.status, value: count() })
      .from(scrapeRuns)
      .where(and(gte(scrapeRuns.startedAt, cutoff)))
      .groupBy(scrapeRuns.status),
  ]);
  const runsLast24h = { ok: 0, failed: 0 };
  for (const row of runRows) {
    if (row.status === 'ok' || row.status === 'failed') runsLast24h[row.status] = Number(row.value);
  }
  return {
    users: num(users),
    admins: num(admins),
    sources: num(allSources),
    enabledSources: num(enabled),
    items: num(allItems),
    itemsLast24h: num(recentItems),
    runsLast24h,
  };
}
