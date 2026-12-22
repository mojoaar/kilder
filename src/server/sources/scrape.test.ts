import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { items, scrapeRuns, sources } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { updateSettings } from '@/server/settings/service';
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
    expect(list).toHaveLength(53);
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

  it('enriches before pruning so thumbnails for pruned items are deleted', async () => {
    const id = await sourceId('dr');
    await updateSettings({ retentionMaxItems: 1 });
    const mediaDir = path.resolve(process.env.MEDIA_DIR ?? 'tmp/test-media');
    mkdirSync(mediaDir, { recursive: true });
    const insertedIds: string[] = [];
    const afterInsert = async (inserted: { id: string }[]) => {
      for (const row of inserted) {
        insertedIds.push(row.id);
        writeFileSync(path.join(mediaDir, `${row.id}.webp`), 'x');
        await db.update(items).set({ imageKey: `${row.id}.webp` }).where(eq(items.id, row.id));
      }
    };
    try {
      const res = await runSource(id, { fetcher: okFetcher, afterInsert });
      expect(res.status).toBe('ok');
      const stored = await db.select().from(items).where(eq(items.sourceId, id));
      expect(stored).toHaveLength(1);
      const files = readdirSync(mediaDir);
      for (const rowId of insertedIds) {
        if (rowId === stored[0]!.id) expect(files).toContain(`${rowId}.webp`);
        else expect(files).not.toContain(`${rowId}.webp`);
      }
    } finally {
      for (const rowId of insertedIds) rmSync(path.join(mediaDir, `${rowId}.webp`), { force: true });
    }
  });

  it('resolves relative links against the post-redirect URL', async () => {
    const id = await sourceId('dr');
    const res = await runSource(id, {
      fetcher: async () => ({ text: drFixture, finalUrl: 'https://moved.dr.example/nyheder' }),
      afterInsert: async () => {},
    });
    expect(res.status).toBe('ok');
    const stored = await db.select().from(items).where(eq(items.sourceId, id));
    expect(stored.length).toBeGreaterThan(0);
    expect(stored.every((row) => row.url.startsWith('https://moved.dr.example/'))).toBe(true);
  });

  it('records the real completion time and duration', async () => {
    const id = await sourceId('dr');
    const start = new Date('2026-12-21T12:00:00Z');
    let calls = 0;
    const clock = () => new Date(start.getTime() + (calls++ === 0 ? 0 : 500));
    await runSource(id, { clock, fetcher: okFetcher, afterInsert: async () => {} });
    const [run] = await db.select().from(scrapeRuns).where(eq(scrapeRuns.sourceId, id));
    expect(run!.finishedAt!.getTime() - run!.startedAt.getTime()).toBe(500);
    expect(run!.durationMs).toBe(500);
  });

  it('backfills pending items through the default enrichment path even with no new items', async () => {
    const id = await sourceId('dr');
    const calls: string[] = [];
    const enrichPending = async (sourceId: string) => {
      calls.push(sourceId);
    };
    const first = await runSource(id, { fetcher: okFetcher, afterInsert: async () => {} });
    expect(first.status).toBe('ok');
    const second = await runSource(id, { fetcher: okFetcher, enrichPending });
    expect(second.newCount).toBe(0);
    expect(calls).toEqual([id]);
  });

  it('stores adapter-provided image URLs as thumbnails during the scrape', async () => {
    const id = await sourceId('apnews');
    const apFixture = readFileSync(path.join(__dirname, '__fixtures__/ap.xml'), 'utf8');
    const saved: string[] = [];
    const res = await runSource(id, {
      fetcher: async () => ({ text: apFixture, finalUrl: 'https://www.bing.com/news' }),
      afterInsert: async () => {},
      saveThumbnail: async (itemId) => {
        saved.push(itemId);
        return `${itemId}.webp`;
      },
    });
    expect(res.status).toBe('ok');
    expect(res.newCount).toBeGreaterThan(0);
    expect(saved).toHaveLength(res.newCount);
    const stored = await db.select().from(items).where(eq(items.sourceId, id));
    expect(stored.every((row) => row.imageKey !== null)).toBe(true);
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

  it('coalesces concurrent runSource calls for the same source into one run', async () => {
    const id = await sourceId('dr');
    let fetches = 0;
    const slowFetcher = async () => {
      fetches++;
      await new Promise((r) => setTimeout(r, 40));
      return { text: drFixture, finalUrl: 'https://www.dr.dk/nyheder' };
    };
    const [a, b] = await Promise.all([
      runSource(id, { fetcher: slowFetcher, afterInsert: async () => {} }),
      runSource(id, { fetcher: slowFetcher, afterInsert: async () => {} }),
    ]);
    expect(fetches).toBe(1);
    expect(b).toEqual(a);
    expect(await db.select().from(scrapeRuns).where(eq(scrapeRuns.sourceId, id))).toHaveLength(1);
  });
});

