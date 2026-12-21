import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { items, scrapeRuns, sources } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { listRecentRuns, listSourcesWithHealth } from './health';

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);

describe('admin health views', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
  });
  afterAll(async () => {
    await closeDb();
  });

  it('derives source status with failing > stale > pending > ok precedence', async () => {
    await db.insert(sources).values([
      { key: 'a-ok', name: 'A Ok', url: 'https://a.test', createdAt: minutesAgo(600), lastOkAt: minutesAgo(5) },
      { key: 'b-failing', name: 'B Failing', url: 'https://b.test', createdAt: minutesAgo(600), lastOkAt: minutesAgo(600), consecutiveFailures: 2 },
      { key: 'c-stale', name: 'C Stale', url: 'https://c.test', createdAt: minutesAgo(600), lastOkAt: minutesAgo(120) },
      { key: 'd-pending', name: 'D Pending', url: 'https://d.test', createdAt: minutesAgo(1) },
    ]);
    const [ok] = await db.select().from(sources).where(eq(sources.key, 'a-ok'));
    await db.insert(items).values([
      { sourceId: ok!.id, title: 'One', url: 'https://a.test/1', canonicalUrl: 'https://a.test/1' },
      { sourceId: ok!.id, title: 'Two', url: 'https://a.test/2', canonicalUrl: 'https://a.test/2' },
    ]);

    const views = await listSourcesWithHealth();
    const byKey = Object.fromEntries(views.map((view) => [view.key, view]));

    expect(views.map((view) => view.key)).toEqual(['a-ok', 'b-failing', 'c-stale', 'd-pending']);
    expect(byKey['a-ok']).toMatchObject({ status: 'ok', stale: false, itemCount: 2 });
    expect(byKey['b-failing']).toMatchObject({ status: 'failing', stale: true, consecutiveFailures: 2 });
    expect(byKey['c-stale']).toMatchObject({ status: 'stale', stale: true });
    expect(byKey['d-pending']).toMatchObject({ status: 'pending', stale: false });
  });

  it('lists recent runs newest first with source names and respects the limit', async () => {
    const [first] = await db
      .insert(sources)
      .values({ key: 'one', name: 'One', url: 'https://one.test' })
      .returning();
    const [second] = await db
      .insert(sources)
      .values({ key: 'two', name: 'Two', url: 'https://two.test' })
      .returning();
    await db.insert(scrapeRuns).values([
      { sourceId: first!.id, startedAt: minutesAgo(30), status: 'ok', itemCount: 5, newCount: 2, durationMs: 100 },
      { sourceId: second!.id, startedAt: minutesAgo(10), status: 'failed', error: 'bad shape', durationMs: 50 },
      { sourceId: first!.id, startedAt: minutesAgo(20), status: 'ok', itemCount: 4, newCount: 0, durationMs: 80 },
    ]);

    const runs = await listRecentRuns(2);

    expect(runs).toHaveLength(2);
    expect(runs[0]).toMatchObject({ sourceKey: 'two', sourceName: 'Two', status: 'failed', error: 'bad shape' });
    expect(runs[1]).toMatchObject({ sourceKey: 'one', sourceName: 'One', status: 'ok', itemCount: 4, newCount: 0 });
    expect(await listRecentRuns()).toHaveLength(3);
  });
});
