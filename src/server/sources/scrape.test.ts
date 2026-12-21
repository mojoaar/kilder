import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { items, scrapeRuns, sources } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { runSource, seedSources } from './scrape';
import { listSources } from './service';

const drFixture = readFileSync(path.join(__dirname, '__fixtures__/dr.html'), 'utf8');
const emptyPage = '<html><body>nothing</body></html>';
const okFetcher = async () => ({ text: drFixture, finalUrl: 'https://www.dr.dk/nyheder' });
const emptyFetcher = async () => ({ text: emptyPage, finalUrl: 'https://www.dr.dk/nyheder' });

async function sourceId(key: string): Promise<string> {
  const [row] = await db.select().from(sources).where(eq(sources.key, key));
  if (!row) throw new Error(`missing source ${key}`);
  return row.id;
}

describe('scrape', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
    await seedSources();
  });
  afterAll(async () => {
    await closeDb();
  });

  it('seeds all adapters and lists sources by name', async () => {
    const list = await listSources();
    expect(list).toHaveLength(9);
    expect(list.map((s) => s.name)).toEqual([...list.map((s) => s.name)].sort());
  });

  it('inserts new items, dedupes on the second run and records runs', async () => {
    const id = await sourceId('dr');
    const first = await runSource(id, { fetcher: okFetcher, afterInsert: async () => {} });
    expect(first.status).toBe('ok');
    expect(first.itemCount).toBeGreaterThanOrEqual(10);
    expect(first.newCount).toBeGreaterThan(0);
    expect(first.newCount).toBeLessThanOrEqual(first.itemCount);

    const second = await runSource(id, { fetcher: okFetcher, afterInsert: async () => {} });
    expect(second.status).toBe('ok');
    expect(second.newCount).toBe(0);
    expect(second.itemCount).toBe(first.itemCount);

    const stored = await db.select().from(items).where(eq(items.sourceId, id));
    expect(stored).toHaveLength(first.newCount);
    const runs = await db.select().from(scrapeRuns).where(eq(scrapeRuns.sourceId, id));
    expect(runs).toHaveLength(2);
    const [src] = await db.select().from(sources).where(eq(sources.id, id));
    expect(src.lastOkAt).toBeInstanceOf(Date);
    expect(src.consecutiveFailures).toBe(0);
  });

  it('marks a run failed on zero items, keeps old items and tracks consecutive failures', async () => {
    const id = await sourceId('dr');
    await runSource(id, { fetcher: okFetcher, afterInsert: async () => {} });
    const f1 = await runSource(id, { fetcher: emptyFetcher });
    expect(f1.status).toBe('failed');
    expect(f1.error).toMatch(/no items/i);
    let [src] = await db.select().from(sources).where(eq(sources.id, id));
    expect(src.consecutiveFailures).toBe(1);
    expect(src.lastError).toMatch(/no items/i);
    const countAfterFail = await db.select().from(items).where(eq(items.sourceId, id));
    expect(countAfterFail.length).toBeGreaterThanOrEqual(10);

    await runSource(id, { fetcher: emptyFetcher });
    [src] = await db.select().from(sources).where(eq(sources.id, id));
    expect(src.consecutiveFailures).toBe(2);

    const ok = await runSource(id, { fetcher: okFetcher, afterInsert: async () => {} });
    expect(ok.status).toBe('ok');
    [src] = await db.select().from(sources).where(eq(sources.id, id));
    expect(src.consecutiveFailures).toBe(0);
    expect(src.lastError).toBeNull();
  });

  it('marks a run failed when fetching throws and records the error', async () => {
    const id = await sourceId('bbc');
    const result = await runSource(id, {
      fetcher: async () => {
        throw new Error('boom');
      },
    });
    expect(result.status).toBe('failed');
    expect(result.error).toBe('boom');
    const runs = await db.select().from(scrapeRuns).where(eq(scrapeRuns.sourceId, id));
    expect(runs).toHaveLength(1);
    expect(runs[0].status).toBe('failed');
  });

  it('refuses disabled and unknown sources without recording a run', async () => {
    const id = await sourceId('dr');
    await db.update(sources).set({ enabled: false }).where(eq(sources.id, id));
    const disabled = await runSource(id, { fetcher: okFetcher });
    expect(disabled.status).toBe('failed');
    const unknown = await runSource('00000000-0000-0000-0000-000000000000', { fetcher: okFetcher });
    expect(unknown.status).toBe('failed');
    expect(await db.select().from(scrapeRuns)).toHaveLength(0);
  });
});
