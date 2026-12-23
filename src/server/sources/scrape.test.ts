import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { client, closeDb, db } from '@/server/db';
import { items, scrapeRuns, sources, user } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { updateSettings } from '@/server/settings/service';
import { latestMail } from '@/test/mail';
import { runSource, seedSources, type ScrapeResult } from './scrape';
import { listSources } from './service';

// Independent probe connections (separate from the app pool) so a test can hold a source's
// advisory lock on a different backend than the one `runSource` reserves.
const probes: ReturnType<typeof postgres>[] = [];

function probe(): ReturnType<typeof postgres> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  probes.push(sql);
  return sql;
}

const MAIL_DIR = path.resolve(process.env.MAIL_DIR ?? 'tmp/test-mail');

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
    await Promise.allSettled(probes.map((p) => p.end({ timeout: 2 })));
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

  it('retries enclosure thumbnails for existing null-image items on a later scrape', async () => {
    const id = await sourceId('apnews');
    const apFixture = readFileSync(path.join(__dirname, '__fixtures__/ap.xml'), 'utf8');
    const feed = async () => ({ text: apFixture, finalUrl: 'https://www.bing.com/news' });

    // First scrape stores nothing: the thumbnail saver transiently fails.
    const first = await runSource(id, {
      fetcher: feed,
      afterInsert: async () => {},
      saveThumbnail: async () => null,
    });
    expect(first.status).toBe('ok');
    expect(first.newCount).toBeGreaterThan(0);
    let stored = await db.select().from(items).where(eq(items.sourceId, id));
    expect(stored.every((row) => row.imageKey === null)).toBe(true);

    // Second scrape offers the same feed with no new insert; it must backfill the null images.
    const saved: string[] = [];
    const second = await runSource(id, {
      fetcher: feed,
      afterInsert: async () => {},
      saveThumbnail: async (itemId) => {
        saved.push(itemId);
        return `${itemId}.webp`;
      },
    });
    expect(second.status).toBe('ok');
    expect(second.newCount).toBe(0);
    expect(saved).toHaveLength(first.newCount);
    stored = await db.select().from(items).where(eq(items.sourceId, id));
    expect(stored.every((row) => row.imageKey !== null)).toBe(true);
  });

  it('does not re-fetch or overwrite an existing thumbnail on a later scrape', async () => {
    const id = await sourceId('apnews');
    const apFixture = readFileSync(path.join(__dirname, '__fixtures__/ap.xml'), 'utf8');
    const feed = async () => ({ text: apFixture, finalUrl: 'https://www.bing.com/news' });

    const first = await runSource(id, {
      fetcher: feed,
      afterInsert: async () => {},
      saveThumbnail: async (itemId) => `${itemId}.webp`,
    });
    expect(first.newCount).toBeGreaterThan(0);
    const before = await db.select().from(items).where(eq(items.sourceId, id));

    let calls = 0;
    const third = await runSource(id, {
      fetcher: feed,
      afterInsert: async () => {},
      saveThumbnail: async () => {
        calls++;
        return 'replaced.webp';
      },
    });
    expect(third.newCount).toBe(0);
    expect(calls).toBe(0);
    const after = await db.select().from(items).where(eq(items.sourceId, id));
    expect(after.map((row) => row.imageKey)).toEqual(before.map((row) => row.imageKey));
  });

  it('retries only same-source items whose offered canonical URL is still missing an image', async () => {
    const id = await sourceId('apnews');
    const other = await sourceId('dr');
    const apFixture = readFileSync(path.join(__dirname, '__fixtures__/ap.xml'), 'utf8');
    const feed = async () => ({ text: apFixture, finalUrl: 'https://www.bing.com/news' });

    // First scrape leaves every image null (transient failure).
    const first = await runSource(id, {
      fetcher: feed,
      afterInsert: async () => {},
      saveThumbnail: async () => null,
    });
    const offeredCount = first.newCount;

    // A same-source item whose canonical URL is not offered must never be touched.
    await db.insert(items).values({
      sourceId: id,
      title: 'Unrelated same-source item',
      url: 'https://apnews.com/article/unrelated',
      canonicalUrl: 'https://apnews.com/article/unrelated',
      imageKey: null,
    });
    // A different-source item mirroring an offered canonical URL must never be touched.
    const [offered] = await db.select().from(items).where(eq(items.sourceId, id)).limit(1);
    await db.insert(items).values({
      sourceId: other,
      title: 'Other source item',
      url: 'https://apnews.com/article/other',
      canonicalUrl: offered!.canonicalUrl,
      imageKey: null,
    });

    const saved: string[] = [];
    const res = await runSource(id, {
      fetcher: feed,
      afterInsert: async () => {},
      saveThumbnail: async (itemId) => {
        saved.push(itemId);
        return `${itemId}.webp`;
      },
    });
    expect(res.newCount).toBe(0);
    expect(saved).toHaveLength(offeredCount);

    const unrelated = await db.select().from(items).where(eq(items.canonicalUrl, 'https://apnews.com/article/unrelated'));
    expect(unrelated[0]!.imageKey).toBeNull();

    const otherSource = await db.select().from(items).where(eq(items.sourceId, other));
    expect(otherSource[0]!.imageKey).toBeNull();
  });

  it('bounds concurrent thumbnail saves to at most four workers', async () => {
    const id = await sourceId('apnews');
    const apFixture = readFileSync(path.join(__dirname, '__fixtures__/ap.xml'), 'utf8');
    let active = 0;
    let maxActive = 0;
    await runSource(id, {
      fetcher: async () => ({ text: apFixture, finalUrl: 'https://www.bing.com/news' }),
      afterInsert: async () => {},
      saveThumbnail: async (itemId) => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((resolve) => setTimeout(resolve, 15));
        active -= 1;
        return `${itemId}.webp`;
      },
    });
    expect(maxActive).toBeGreaterThan(0);
    expect(maxActive).toBeLessThanOrEqual(4);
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

  it('skips a run held by another lock holder without touching the source', async () => {
    const id = await sourceId('dr');
    const sql = probe();
    const [locked] = await sql.unsafe<{ ok: boolean }[]>(
      `select pg_try_advisory_lock(hashtextextended($1, 0)) as ok`,
      [`scrape:${id}`],
    );
    expect(locked!.ok).toBe(true);

    let fetches = 0;
    const result = await runSource(id, {
      fetcher: async () => {
        fetches++;
        return { text: drFixture, finalUrl: 'https://www.dr.dk/nyheder' };
      },
    });

    expect(result).toEqual({
      sourceId: id,
      status: 'skipped',
      itemCount: 0,
      newCount: 0,
      error: 'already running',
    });
    expect(fetches).toBe(0);
    expect(await db.select().from(items).where(eq(items.sourceId, id))).toHaveLength(0);
    expect(await db.select().from(scrapeRuns).where(eq(scrapeRuns.sourceId, id))).toHaveLength(0);
    const [src] = await db.select().from(sources).where(eq(sources.id, id));
    expect(src!.lastRunAt).toBeNull();
    expect(src!.lastOkAt).toBeNull();
    expect(src!.lastError).toBeNull();
    expect(src!.consecutiveFailures).toBe(0);

    // Releasing the lock frees the source for a genuine run.
    await sql.unsafe(`select pg_advisory_unlock(hashtextextended($1, 0))`, [`scrape:${id}`]);
    const retry = await runSource(id, { fetcher: okFetcher, afterInsert: async () => {} });
    expect(retry.status).toBe('ok');
    expect(retry.newCount).toBeGreaterThan(0);
  });

  it('a stale completion does not overwrite a newer lastRunAt/health or emit a false alert', async () => {
    const id = await sourceId('dr');
    await db.insert(user).values({
      id: 'admin-stale',
      name: 'Admin',
      email: 'admin-stale@example.test',
      role: 'admin',
      emailVerified: true,
    });
    await updateSettings({ failureAlerts: true });
    rmSync(MAIL_DIR, { recursive: true, force: true });

    let entered!: () => void;
    const enteredPromise = new Promise<void>((r) => (entered = r));
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const run = runSource(id, {
      fetcher: async () => {
        entered();
        await gate;
        return { text: emptyPage, finalUrl: 'https://www.dr.dk/nyheder' };
      },
    });
    await enteredPromise;

    // A newer owner stamps the source while this run is still in flight.
    const newer = new Date(Date.now() + 60_000);
    await db
      .update(sources)
      .set({ lastRunAt: newer, lastError: 'newer owner', consecutiveFailures: 7 })
      .where(eq(sources.id, id));

    release();
    const result = await run;

    expect(result.status).toBe('failed');
    const [src] = await db.select().from(sources).where(eq(sources.id, id));
    expect(src!.lastRunAt!.getTime()).toBe(newer.getTime());
    expect(src!.lastError).toBe('newer owner');
    expect(src!.consecutiveFailures).toBe(7);
    expect(src!.lastOkAt).toBeNull();

    // A stale completion owns nothing: no health change, no history row, no alert.
    const runs = await db.select().from(scrapeRuns).where(eq(scrapeRuns.sourceId, id));
    expect(runs).toHaveLength(0);
    expect(() => latestMail(MAIL_DIR)).toThrow();
  });

  it('a stale success does not overwrite a newer run health', async () => {
    const id = await sourceId('dr');
    let entered!: () => void;
    const enteredPromise = new Promise<void>((r) => (entered = r));
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const run = runSource(id, {
      fetcher: async () => {
        entered();
        await gate;
        return { text: drFixture, finalUrl: 'https://www.dr.dk/nyheder' };
      },
      afterInsert: async () => {},
    });
    await enteredPromise;

    const newer = new Date(Date.now() + 60_000);
    await db
      .update(sources)
      .set({ lastRunAt: newer, lastError: 'newer failure', consecutiveFailures: 3 })
      .where(eq(sources.id, id));

    release();
    const result = await run;

    expect(result.status).toBe('ok');
    const [src] = await db.select().from(sources).where(eq(sources.id, id));
    expect(src!.lastRunAt!.getTime()).toBe(newer.getTime());
    expect(src!.lastError).toBe('newer failure');
    expect(src!.consecutiveFailures).toBe(3);
    expect(src!.lastOkAt).toBeNull();
  });

  async function expectSingleFailedRun(id: string, result: ScrapeResult) {
    expect(result.status).toBe('failed');
    expect(result.error).toBeTruthy();
    const runs = await db.select().from(scrapeRuns).where(eq(scrapeRuns.sourceId, id));
    expect(runs).toHaveLength(1);
    expect(runs[0]!.status).toBe('failed');
    const [src] = await db.select().from(sources).where(eq(sources.id, id));
    expect(src!.consecutiveFailures).toBe(1);
    expect(src!.lastOkAt).toBeNull();
    expect(src!.lastError).toBe(result.error);
  }

  it('records exactly one failed run when the adapter is unknown', async () => {
    const [src] = await db
      .insert(sources)
      .values({ key: 'no-such-adapter', name: 'Unknown', url: 'https://unknown.example', kind: 'builtin' })
      .returning();
    const result = await runSource(src!.id, { fetcher: okFetcher });
    await expectSingleFailedRun(src!.id, result);
    expect(result.error).toMatch(/unknown adapter/i);
  });

  it('records exactly one failed run when item insert throws', async () => {
    const id = await sourceId('dr');
    const result = await runSource(id, {
      fetcher: okFetcher,
      insertItems: async () => {
        throw new Error('insert boom');
      },
    });
    await expectSingleFailedRun(id, result);
    expect(result.error).toBe('insert boom');
  });

  it('records exactly one failed run when thumbnail saving throws', async () => {
    const id = await sourceId('apnews');
    const apFixture = readFileSync(path.join(__dirname, '__fixtures__/ap.xml'), 'utf8');
    const result = await runSource(id, {
      fetcher: async () => ({ text: apFixture, finalUrl: 'https://www.bing.com/news' }),
      saveThumbnail: async () => {
        throw new Error('thumb boom');
      },
    });
    await expectSingleFailedRun(id, result);
    expect(result.error).toBe('thumb boom');
  });

  it('records exactly one failed run when enrichment throws, never a success row first', async () => {
    const id = await sourceId('dr');
    const result = await runSource(id, {
      fetcher: okFetcher,
      afterInsert: async () => {
        throw new Error('enrich boom');
      },
    });
    await expectSingleFailedRun(id, result);
    expect(result.error).toBe('enrich boom');
  });

  it('records exactly one failed run when pruning throws', async () => {
    const id = await sourceId('dr');
    const result = await runSource(id, {
      fetcher: okFetcher,
      afterInsert: async () => {},
      prune: async () => {
        throw new Error('prune boom');
      },
    });
    await expectSingleFailedRun(id, result);
    expect(result.error).toBe('prune boom');
  });

  it('records exactly one failed run when media cleanup throws', async () => {
    const id = await sourceId('dr');
    const result = await runSource(id, {
      fetcher: okFetcher,
      afterInsert: async () => {},
      prune: async () => ({ deleted: 1, imageKeys: ['stale.webp'] }),
      deleteMedia: async () => {
        throw new Error('delete boom');
      },
    });
    await expectSingleFailedRun(id, result);
    expect(result.error).toBe('delete boom');
  });

  it('keeps push failures nonfatal', async () => {
    const id = await sourceId('dr');
    const result = await runSource(id, {
      fetcher: okFetcher,
      afterInsert: async () => {},
      sendPush: async () => {
        throw new Error('push down');
      },
    });
    expect(result.status).toBe('ok');
    const runs = await db.select().from(scrapeRuns).where(eq(scrapeRuns.sourceId, id));
    expect(runs).toHaveLength(1);
    expect(runs[0]!.status).toBe('ok');
    const [src] = await db.select().from(sources).where(eq(sources.id, id));
    expect(src!.lastOkAt).toBeInstanceOf(Date);
    expect(src!.consecutiveFailures).toBe(0);
  });

  it('prunes 30-day run history after a terminal success', async () => {
    const id = await sourceId('dr');
    const old = new Date(Date.now() - 40 * 86_400_000);
    await db.insert(scrapeRuns).values({
      sourceId: id,
      startedAt: old,
      finishedAt: old,
      status: 'ok',
      durationMs: 0,
    });
    const result = await runSource(id, { fetcher: okFetcher, afterInsert: async () => {} });
    expect(result.status).toBe('ok');
    const runs = await db.select().from(scrapeRuns).where(eq(scrapeRuns.sourceId, id));
    expect(runs).toHaveLength(1);
    expect(runs[0]!.status).toBe('ok');
    expect(runs[0]!.startedAt.getTime()).toBeGreaterThan(old.getTime());
  });

  it('rolls back success health when the success-run insert fails (no double record)', async () => {
    const id = await sourceId('dr');
    const fn = 'c3_fail_success_insert';
    const trig = 'c3_fail_success_insert_trg';
    try {
      // Fault injection scoped to this source's success insert only: a BEFORE INSERT trigger
      // raises after the source UPDATE has run inside recordSuccess's transaction.
      await client.unsafe(`DROP TRIGGER IF EXISTS ${trig} ON scrape_runs`);
      await client.unsafe(`DROP FUNCTION IF EXISTS ${fn}()`);
      await client.unsafe(
        `CREATE FUNCTION ${fn}() RETURNS trigger AS $$
         BEGIN
           IF NEW.source_id = '${id}'::uuid AND NEW.status = 'ok' THEN
             RAISE EXCEPTION 'forced success-outcome persistence failure';
           END IF;
           RETURN NEW;
         END;
         $$ LANGUAGE plpgsql`,
      );
      await client.unsafe(
        `CREATE TRIGGER ${trig} BEFORE INSERT ON scrape_runs FOR EACH ROW EXECUTE FUNCTION ${fn}()`,
      );

      // The terminal write fails and propagates once (never swallowed nor converted into a
      // failed outcome); withDbLock still releases the advisory lock.
      await expect(
        runSource(id, { fetcher: okFetcher, afterInsert: async () => {} }),
      ).rejects.toThrow(/scrape_runs/);

      // The source UPDATE rolled back with the transaction: no success health, no failure
      // health, and no scrape_runs row at all (a success history row can never be followed
      // by a separate failed row).
      const [src] = await db.select().from(sources).where(eq(sources.id, id));
      expect(src!.lastOkAt).toBeNull();
      expect(src!.lastError).toBeNull();
      expect(src!.consecutiveFailures).toBe(0);
      expect(src!.lastRunAt).toBeInstanceOf(Date); // ownership stamp persists separately
      expect(await db.select().from(scrapeRuns).where(eq(scrapeRuns.sourceId, id))).toHaveLength(0);
    } finally {
      await client.unsafe(`DROP TRIGGER IF EXISTS ${trig} ON scrape_runs`);
      await client.unsafe(`DROP FUNCTION IF EXISTS ${fn}()`);
    }

    // With the fault removed, a normal run succeeds and records exactly one success row.
    const ok = await runSource(id, { fetcher: okFetcher, afterInsert: async () => {} });
    expect(ok.status).toBe('ok');
    const runs = await db.select().from(scrapeRuns).where(eq(scrapeRuns.sourceId, id));
    expect(runs).toHaveLength(1);
    expect(runs[0]!.status).toBe('ok');
  });
});

