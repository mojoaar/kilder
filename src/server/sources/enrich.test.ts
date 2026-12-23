import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { client, closeDb, db } from '@/server/db';
import { items, sources, subscriptions, user, userItemStates } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { mediaExists } from '../media/store';
import { enrichItems, enrichSourcePending, extractMetadata } from './enrich';
import { MarkupTooComplexError } from './markup';

/** A manually-resolved promise used to gate a fetcher until a test step is ready. */
function gate() {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

/** Reserves a connection, opens a transaction, and holds the item row FOR UPDATE. */
async function holdItemLock(itemId: string) {
  const reserved = await client.reserve();
  await reserved.unsafe('begin');
  await reserved.unsafe(`select * from items where id = '${itemId}' for update`);
  let open = true;
  return {
    release: async () => {
      if (open) {
        await reserved.unsafe('rollback').catch(() => {});
        open = false;
        reserved.release();
      }
    },
  };
}

/** Polls pg_stat_activity until `expected` writers are blocked on a query matching `pattern`. */
async function waitForBlockedOn(pattern: string, expected = 1, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const rows = (await client.unsafe(
      `select count(*)::int as blocked
         from pg_stat_activity
        where state = 'active'
          and wait_event_type = 'Lock'
          and query ilike '${pattern}'`,
    )) as { blocked: number }[];
    if (Number(rows[0]?.blocked ?? 0) >= expected) return;
    if (Date.now() >= deadline) {
      throw new Error(`timed out waiting for ${expected} writers blocked on ${pattern}`);
    }
    await new Promise((r) => setTimeout(r, 25));
  }
}

describe('extractMetadata', () => {
  it('prefers og:description and falls back to meta description', () => {
    const html = `<html><head>
      <meta property="og:description" content="OG teaser &amp; more">
      <meta name="description" content="Plain teaser">
      <meta property="og:image" content="/img/a.jpg">
      <meta name="twitter:image" content="/img/b.jpg">
    </head></html>`;
    const meta = extractMetadata(html, 'https://news.example/story/1');
    expect(meta.teaser).toBe('OG teaser & more');
    expect(meta.imageUrl).toBe('https://news.example/img/a.jpg');
    expect(meta.publishedAt).toBeNull();
  });

  it('uses twitter:image and meta description when og tags are missing', () => {
    const html = `<html><head>
      <meta name="description" content="Only description">
      <meta name="twitter:image" content="https://cdn.example/t.png">
    </head></html>`;
    const meta = extractMetadata(html, 'https://news.example/');
    expect(meta.teaser).toBe('Only description');
    expect(meta.imageUrl).toBe('https://cdn.example/t.png');
  });

  it('falls back to the first content image when no og or twitter image exists', () => {
    const html = `<html><body>
      <img src="/img/logo.svg" class="site-logo" width="120">
      <img src="/img/tiny.png" width="40" height="40">
      <img src="/img/asset/hero.jpeg?fm=jpg&w=2048" alt="" width="2048" height="1200">
      <img src="/img/asset/second.jpeg" width="1200" height="800">
    </body></html>`;
    const meta = extractMetadata(html, 'https://www.tv2ostjylland.dk/norddjurs/story');
    expect(meta.imageUrl).toBe('https://www.tv2ostjylland.dk/img/asset/hero.jpeg?fm=jpg&w=2048');
  });

  it('does not borrow images from unrelated articles when the main article has none', () => {
    const html = `<html><head>
      <meta property="og:title" content="Main story">
    </head><body>
      <article><h1>Main story</h1><p>Text only.</p></article>
      <article><h2>Other story</h2><img src="/img/sidebar.jpeg" width="1200"></article>
    </body></html>`;
    expect(extractMetadata(html, 'https://news.example/a').imageUrl).toBeNull();
    const withImage = html.replace('<p>Text only.</p>', '<img src="/img/main.jpeg" width="1200">');
    expect(extractMetadata(withImage, 'https://news.example/a').imageUrl).toBe(
      'https://news.example/img/main.jpeg',
    );
  });

  it('ignores unsafe image urls and returns nulls when nothing is present', () => {
    const html = `<html><head><meta property="og:image" content="javascript:alert(1)"></head></html>`;
    expect(extractMetadata(html, 'https://news.example/')).toEqual({ teaser: null, imageUrl: null, publishedAt: null });
  });

  it('rejects deeply nested article markup with a bounded error instead of a stack overflow', () => {
    const depth = 4800;
    const deep = '<html><body>' + '<div>'.repeat(depth) + '</div>'.repeat(depth) + '</body></html>';
    expect(() => extractMetadata(deep, 'https://news.example/deep')).toThrowError(MarkupTooComplexError);
  });
});

describe('enrichItems', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
  });
  afterAll(async () => {
    await closeDb();
  });

  const article = `<html><head>
    <meta property="og:description" content="A good teaser">
    <meta property="og:image" content="https://cdn.example/img.jpg">
  </head></html>`;

  async function seed(count: number) {
    const [source] = await db
      .insert(sources)
      .values({ key: 'dr', name: 'DR', url: 'https://dr.dk' })
      .returning();
    return db
      .insert(items)
      .values(
        Array.from({ length: count }, (_, i) => ({
          sourceId: source.id,
          title: `Headline number ${i}`,
          url: `https://dr.dk/${i}`,
          canonicalUrl: `https://dr.dk/${i}`,
        })),
      )
      .returning();
  }

  it('caps work at the limit and stores teaser and image key', async () => {
    const rows = await seed(3);
    const saved: string[] = [];
    await enrichItems(rows, {
      limit: 2,
      fetcher: async (url) => ({ text: article, finalUrl: url }),
      save: async (id) => {
        saved.push(id);
        return `${id}.webp`;
      },
    });
    const stored = await db.select().from(items).orderBy(items.title);
    expect(stored.filter((i) => i.teaser === 'A good teaser')).toHaveLength(2);
    expect(saved).toHaveLength(2);
    expect(stored.filter((i) => i.imageKey)).toHaveLength(2);
    const untouched = await db.select().from(items).where(eq(items.id, rows[2]!.id));
    expect(untouched[0].teaser).toBeNull();
  });

  it('backfills incomplete items of a source and leaves complete ones alone', async () => {
    const [source] = await db
      .insert(sources)
      .values({ key: 'cnn', name: 'CNN', url: 'https://cnn.example' })
      .returning();
    const rows = await db
      .insert(items)
      .values([
        {
          sourceId: source!.id,
          title: 'Complete',
          url: 'https://cnn.example/complete',
          canonicalUrl: 'https://cnn.example/complete',
          teaser: 'Already there',
          imageKey: '00000000-0000-0000-0000-000000000001.webp',
        },
        {
          sourceId: source!.id,
          title: 'No teaser',
          url: 'https://cnn.example/no-teaser',
          canonicalUrl: 'https://cnn.example/no-teaser',
        },
        {
          sourceId: source!.id,
          title: 'No image',
          url: 'https://cnn.example/no-image',
          canonicalUrl: 'https://cnn.example/no-image',
          teaser: 'Has teaser',
        },
      ])
      .returning();
    const fetched: string[] = [];
    const saved: string[] = [];
    const mediaDir = path.resolve(process.env.MEDIA_DIR ?? 'tmp/test-media');
    mkdirSync(mediaDir, { recursive: true });
    const completeFile = path.join(mediaDir, rows[0]!.imageKey!);
    writeFileSync(completeFile, 'x');
    try {
      await enrichSourcePending(source!.id, {
        fetcher: async (url) => {
          fetched.push(url);
          return { text: article, finalUrl: url };
        },
        save: async (id) => {
          saved.push(id);
          return `${id}.webp`;
        },
      });
    } finally {
      rmSync(completeFile, { force: true });
    }
    expect(fetched.sort()).toEqual(['https://cnn.example/no-image', 'https://cnn.example/no-teaser']);
    expect(saved.sort()).toEqual([rows[1]!.id, rows[2]!.id].sort());
    const stored = await db.select().from(items).orderBy(items.title);
    expect(stored.every((row) => row.teaser !== null && row.imageKey !== null)).toBe(true);
  });

  it('re-enriches items whose thumbnail file is missing on disk', async () => {
    const [source] = await db
      .insert(sources)
      .values({ key: 'dr2', name: 'DR2', url: 'https://dr2.example' })
      .returning();
    const [row] = await db
      .insert(items)
      .values({
        sourceId: source!.id,
        title: 'Dangling image',
        url: 'https://dr2.example/1',
        canonicalUrl: 'https://dr2.example/1',
        teaser: 'Has teaser',
        imageKey: '00000000-0000-0000-0000-000000000002.webp',
      })
      .returning();
    const fetched: string[] = [];
    await enrichSourcePending(source!.id, {
      fetcher: async (url) => {
        fetched.push(url);
        return { text: article, finalUrl: url };
      },
      save: async () => '00000000-0000-0000-0000-000000000002.webp',
    });
    expect(fetched).toEqual(['https://dr2.example/1']);
    const [after] = await db.select().from(items).where(eq(items.id, row!.id));
    expect(after!.imageKey).toBe('00000000-0000-0000-0000-000000000002.webp');
  });

  it('looks up a Bing News thumbnail when a blocked article page cannot be fetched', async () => {
    const [source] = await db
      .insert(sources)
      .values({ key: 'reuters', name: 'Reuters', url: 'https://www.reuters.com' })
      .returning();
    const [row] = await db
      .insert(items)
      .values({
        sourceId: source!.id,
        title: 'Nvidia to help develop research centre',
        url: 'https://www.reuters.com/business/story/',
        canonicalUrl: 'https://www.reuters.com/business/story/',
      })
      .returning();
    const bingRss = `<rss><channel><item>
      <title>Nvidia to help develop research centre</title>
      <link>http://www.bing.com/news/apiclick.aspx?url=https%3A%2F%2Fwww.yahoo.com%2Fnews%2Fstory.html</link>
      <News:Image>http://www.bing.com/th?id=abc&amp;pid=News</News:Image>
    </item></channel></rss>`;
    const savedImages: string[] = [];
    await enrichItems(
      [{ id: row!.id, url: row!.url, title: row!.title, teaser: null, imageKey: null }],
      {
        fetcher: async (url) => {
          if (url.startsWith('https://www.bing.com/')) return { text: bingRss, finalUrl: url };
          throw new Error('401 unauthorized');
        },
        save: async (_id, imageUrl) => {
          savedImages.push(imageUrl);
          return 'thumb.webp';
        },
      },
    );
    expect(savedImages).toEqual(['https://www.bing.com/th?id=abc&pid=News']);
    const [stored] = await db.select().from(items).where(eq(items.id, row!.id));
    expect(stored!.imageKey).toBe('thumb.webp');
  });

  it('contains deeply nested Bing News markup as a best-effort no-op instead of crashing', async () => {
    const [source] = await db
      .insert(sources)
      .values({ key: 'apnews-hostile', name: 'AP News', url: 'https://www.apnews.com' })
      .returning();
    const [row] = await db
      .insert(items)
      .values({
        sourceId: source!.id,
        title: 'Hostile syndicated story',
        url: 'https://www.apnews.com/article/hostile',
        canonicalUrl: 'https://www.apnews.com/article/hostile',
      })
      .returning();
    const deepBing =
      '<rss><channel><item>' +
      `<title>Hostile syndicated story</title>` +
      `<link>https://www.apnews.com/article/hostile</link>` +
      '<a>'.repeat(4800) +
      '</a>'.repeat(4800) +
      '</item></channel></rss>';
    await enrichItems(
      [{ id: row!.id, url: row!.url, title: row!.title, teaser: null, imageKey: null }],
      {
        fetcher: async (url) => {
          if (url.startsWith('https://www.bing.com/')) return { text: deepBing, finalUrl: url };
          throw new Error('403 blocked');
        },
        save: async () => 'never.webp',
      },
    );
    const [stored] = await db.select().from(items).where(eq(items.id, row!.id));
    expect(stored!.teaser).toBeNull();
    expect(stored!.imageKey).toBeNull();
  });

  it('extracts article:published_time and datePublished', () => {
    const withMeta = '<html><head><meta property="article:published_time" content="2026-12-22T04:20:17.657Z"></head></html>';
    expect(extractMetadata(withMeta, 'https://news.example/').publishedAt?.toISOString()).toBe('2026-12-22T04:20:17.657Z');
    const withLd = '<html><head><script type="application/ld+json">{"datePublished":"2026-12-22T05:00:00Z"}</script></head></html>';
    expect(extractMetadata(withLd, 'https://news.example/').publishedAt?.toISOString()).toBe('2026-12-22T05:00:00.000Z');
  });

  it('refreshes placeholder dates and drops duplicate items revealed by a redirect', async () => {
    const [source] = await db
      .insert(sources)
      .values({ key: 'tv2', name: 'TV2', url: 'https://nyheder.tv2.dk' })
      .returning();
    const rows = await db
      .insert(items)
      .values([
        {
          sourceId: source!.id,
          title: 'Original article',
          url: 'https://nyheder.tv2.dk/samfund/2026-12-22-original',
          canonicalUrl: 'https://nyheder.tv2.dk/samfund/2026-12-22-original',
          publishedAt: new Date('2026-12-22T04:20:17.657Z'),
          teaser: 'Has teaser',
          imageKey: '11111111-1111-1111-1111-111111111111.webp',
        },
        {
          sourceId: source!.id,
          title: 'Old slug',
          url: 'https://nyheder.tv2.dk/samfund/2026-12-22-old-slug',
          canonicalUrl: 'https://nyheder.tv2.dk/samfund/2026-12-22-old-slug',
          publishedAt: new Date('2026-12-22T12:00:00.000Z'),
        },
      ])
      .returning();
    const fetched: string[] = [];
    const page = '<html><head><meta property="article:published_time" content="2026-12-22T04:20:17.657Z"></head><body><h1>Old slug</h1></body></html>';
    await enrichItems(
      [
        {
          id: rows[0]!.id,
          sourceId: source!.id,
          url: rows[0]!.url,
          canonicalUrl: rows[0]!.canonicalUrl,
          title: rows[0]!.title,
          teaser: 'Has teaser',
          imageKey: '11111111-1111-1111-1111-111111111111.webp',
          publishedAt: new Date('2026-12-22T12:00:00.000Z'),
        },
        {
          id: rows[1]!.id,
          sourceId: source!.id,
          url: rows[1]!.url,
          canonicalUrl: rows[1]!.canonicalUrl,
          title: rows[1]!.title,
          teaser: null,
          imageKey: null,
          publishedAt: rows[1]!.publishedAt,
        },
      ],
      {
        fetcher: async (url) => {
          fetched.push(url);
          return {
            text: page,
            finalUrl: url.includes('old-slug')
              ? 'https://nyheder.tv2.dk/samfund/2026-12-22-original'
              : url,
          };
        },
        save: async () => 'never.webp',
      },
    );
    expect(fetched).toHaveLength(2);
    const stored = await db.select().from(items).where(eq(items.sourceId, source!.id));
    expect(stored).toHaveLength(1);
    expect(stored[0]!.id).toBe(rows[0]!.id);
    expect(stored[0]!.publishedAt?.toISOString()).toBe('2026-12-22T04:20:17.657Z');
  });

  it('continues enriching remaining items in the batch after deleting redirect duplicates', async () => {
    const [source] = await db
      .insert(sources)
      .values({ key: 'tv2-batch', name: 'TV2 Batch', url: 'https://nyheder.tv2.dk' })
      .returning();
    const [canonical] = await db
      .insert(items)
      .values({
        sourceId: source!.id,
        title: 'Canonical story',
        url: 'https://nyheder.tv2.dk/samfund/2026-12-22-canonical',
        canonicalUrl: 'https://nyheder.tv2.dk/samfund/2026-12-22-canonical',
        teaser: 'Existing teaser',
        imageKey: 'existing.webp',
      })
      .returning();
    const pendingRows = await db
      .insert(items)
      .values(
        Array.from({ length: 6 }, (_, idx) => ({
          sourceId: source!.id,
          title: `Story ${idx}`,
          url: `https://nyheder.tv2.dk/samfund/2026-12-22-story-${idx}`,
          canonicalUrl: `https://nyheder.tv2.dk/samfund/2026-12-22-story-${idx}`,
        })),
      )
      .returning();

    const articleHtml =
      '<html><head><meta property="og:description" content="Enriched teaser"><meta property="og:image" content="https://nyheder.tv2.dk/img.jpg"></head></html>';

    await enrichItems(
      pendingRows.map((row) => ({
        id: row.id,
        sourceId: source!.id,
        url: row.url,
        canonicalUrl: row.canonicalUrl,
        title: row.title,
        teaser: null,
        imageKey: null,
      })),
      {
        concurrency: 2,
        fetcher: async (url) => ({
          text: articleHtml,
          finalUrl:
            url.endsWith('-0') || url.endsWith('-1')
              ? canonical!.url
              : url,
        }),
        save: async (id) => `${id}.webp`,
      },
    );

    const remaining = await db.select().from(items).where(eq(items.sourceId, source!.id));
    expect(remaining).toHaveLength(5);
    const enrichedNormal = remaining.filter((row) => row.id !== canonical!.id && row.teaser === 'Enriched teaser');
    expect(enrichedNormal).toHaveLength(4);
  });

  it('skips items that already have data and survives a failing fetch', async () => {
    const rows = await seed(2);
    const calls: string[] = [];
    await enrichItems(
      [{ ...rows[0]!, teaser: 'Already', imageKey: 'a.webp' }, rows[1]!],
      {
        fetcher: async (url) => {
          calls.push(url);
          throw new Error('network down');
        },
        save: async () => 'never.webp',
      },
    );
    expect(calls).toEqual(['https://dr.dk/1']);
    const stored = await db.select().from(items).where(eq(items.id, rows[1]!.id));
    expect(stored[0].teaser).toBeNull();
  });

  it('counts a failed fetch as an attempt and never counts unselected items', async () => {
    const [source] = await db
      .insert(sources)
      .values({ key: 'acct', name: 'Acct', url: 'https://acct.example' })
      .returning();
    const mediaDir = path.resolve(process.env.MEDIA_DIR ?? 'tmp/test-media');
    mkdirSync(mediaDir, { recursive: true });
    const completeKey = '00000000-0000-0000-0000-0000000000cc.webp';
    writeFileSync(path.join(mediaDir, completeKey), 'x');
    try {
      const rows = await db
        .insert(items)
        .values([
          { sourceId: source!.id, title: 'Complete', url: 'https://acct.example/c', canonicalUrl: 'https://acct.example/c', teaser: 'done', imageKey: completeKey },
          { sourceId: source!.id, title: 'Incomplete', url: 'https://acct.example/i', canonicalUrl: 'https://acct.example/i' },
        ])
        .returning();
      await enrichSourcePending(source!.id, {
        fetcher: async () => {
          throw new Error('network down');
        },
        save: async () => 'never.webp',
      });
      const [complete] = await db.select().from(items).where(eq(items.id, rows[0]!.id));
      const [incomplete] = await db.select().from(items).where(eq(items.id, rows[1]!.id));
      expect(complete!.enrichmentAttemptCount).toBe(0);
      expect(complete!.enrichmentAttemptedAt).toBeNull();
      expect(incomplete!.enrichmentAttemptCount).toBe(1);
      expect(incomplete!.enrichmentAttemptedAt).toBeInstanceOf(Date);
    } finally {
      rmSync(path.join(mediaDir, completeKey), { force: true });
    }
  });

  it('schedules never-attempted items before retried failures and processes them eventually', async () => {
    const [source] = await db
      .insert(sources)
      .values({ key: 'fair', name: 'Fair', url: 'https://fair.example' })
      .returning();
    const base = Date.UTC(2026, 0, 1);
    const at = (ms: number) => new Date(base + ms);
    await db.insert(items).values([
      { sourceId: source!.id, title: 'newest-1', url: 'https://fair.example/1', canonicalUrl: 'https://fair.example/1', firstSeenAt: at(4000) },
      { sourceId: source!.id, title: 'newest-2', url: 'https://fair.example/2', canonicalUrl: 'https://fair.example/2', firstSeenAt: at(3000) },
      { sourceId: source!.id, title: 'newest-3', url: 'https://fair.example/3', canonicalUrl: 'https://fair.example/3', firstSeenAt: at(2000) },
      { sourceId: source!.id, title: 'sentinel', url: 'https://fair.example/sentinel', canonicalUrl: 'https://fair.example/sentinel', firstSeenAt: at(1000) },
    ]);

    const articleHtml = '<html><head><meta property="og:description" content="Enriched teaser"></head></html>';
    const calls: string[] = [];
    const opts = {
      limit: 3,
      concurrency: 1,
      fetcher: async (url: string) => {
        calls.push(url);
        if (url.includes('/sentinel')) return { text: articleHtml, finalUrl: url };
        throw new Error('permanent failure');
      },
      save: async (id: string) => `${id}.webp`,
    };

    await enrichSourcePending(source!.id, opts);

    // First pass selects only the three newest (never-attempted) items, newest first.
    expect(calls.splice(0)).toEqual([
      'https://fair.example/1',
      'https://fair.example/2',
      'https://fair.example/3',
    ]);
    const afterFirst = await db.select().from(items).where(eq(items.sourceId, source!.id));
    const sentinelFirst = afterFirst.find((r) => r.title === 'sentinel')!;
    expect(sentinelFirst.enrichmentAttemptCount).toBe(0);
    expect(sentinelFirst.enrichmentAttemptedAt).toBeNull();

    await enrichSourcePending(source!.id, opts);

    // The never-attempted sentinel jumps ahead of the already-failed (retried) items.
    expect(calls.splice(0)).toEqual([
      'https://fair.example/sentinel',
      'https://fair.example/1',
      'https://fair.example/2',
    ]);
    const afterSecond = await db.select().from(items).where(eq(items.sourceId, source!.id));
    const sentinel = afterSecond.find((r) => r.title === 'sentinel')!;
    expect(sentinel.enrichmentAttemptCount).toBe(1);
    expect(sentinel.teaser).toBe('Enriched teaser');
    expect(sentinel.enrichmentAttemptedAt).toBeInstanceOf(Date);
    const retryCounts = afterSecond
      .filter((r) => r.title.startsWith('newest-'))
      .map((r) => r.enrichmentAttemptCount);
    expect(retryCounts).toHaveLength(3);
    expect(retryCounts.filter((c) => c === 2)).toHaveLength(2);
    expect(retryCounts.filter((c) => c === 1)).toHaveLength(1);
  });

  it('records the attempt before fetch so a merged duplicate is counted and its survivor is not', async () => {
    const [source] = await db
      .insert(sources)
      .values({ key: 'merge-acct', name: 'MergeAcct', url: 'https://mergeacct.example' })
      .returning();
    const mediaDir = path.resolve(process.env.MEDIA_DIR ?? 'tmp/test-media');
    mkdirSync(mediaDir, { recursive: true });
    const survivorKey = '00000000-0000-0000-0000-0000000000ee.webp';
    writeFileSync(path.join(mediaDir, survivorKey), 'x');
    try {
      const canonicalUrl = 'https://mergeacct.example/story/canonical';
      const [survivor] = await db
        .insert(items)
        .values({ sourceId: source!.id, title: 'Canonical', url: canonicalUrl, canonicalUrl, teaser: 'Existing', imageKey: survivorKey })
        .returning();
      const [dup] = await db
        .insert(items)
        .values({ sourceId: source!.id, title: 'Old slug', url: 'https://mergeacct.example/story/old', canonicalUrl: 'https://mergeacct.example/story/old' })
        .returning();
      let observedCount: number | null = null;
      await enrichSourcePending(source!.id, {
        fetcher: async (url) => {
          if (url === dup!.url) {
            const [row] = await db.select().from(items).where(eq(items.id, dup!.id));
            observedCount = row.enrichmentAttemptCount;
          }
          return { text: '<html></html>', finalUrl: canonicalUrl };
        },
        save: async () => null,
      });
      expect(observedCount).toBe(1);
      const remaining = await db.select().from(items).where(eq(items.sourceId, source!.id));
      expect(remaining).toHaveLength(1);
      expect(remaining[0]!.id).toBe(survivor!.id);
      expect(remaining[0]!.enrichmentAttemptCount).toBe(0);
      expect(remaining[0]!.enrichmentAttemptedAt).toBeNull();
    } finally {
      rmSync(path.join(mediaDir, survivorKey), { force: true });
    }
  });

  it('deduplicates an item that is missing both its teaser and its thumbnail file', async () => {
    const [source] = await db
      .insert(sources)
      .values({ key: 'dupimg', name: 'DupImg', url: 'https://dupimg.example' })
      .returning();
    const mediaDir = path.resolve(process.env.MEDIA_DIR ?? 'tmp/test-media');
    mkdirSync(mediaDir, { recursive: true });
    const missingKey = '00000000-0000-0000-0000-0000000000dd.webp';
    const [row] = await db
      .insert(items)
      .values({
        sourceId: source!.id,
        title: 'Both missing',
        url: 'https://dupimg.example/1',
        canonicalUrl: 'https://dupimg.example/1',
        imageKey: missingKey,
      })
      .returning();
    const fetched: string[] = [];
    try {
      await enrichSourcePending(source!.id, {
        fetcher: async (url) => {
          fetched.push(url);
          return { text: article, finalUrl: url };
        },
        save: async (id) => `${id}.webp`,
      });
    } finally {
      rmSync(path.join(mediaDir, missingKey), { force: true });
    }
    expect(fetched).toEqual(['https://dupimg.example/1']);
    const [after] = await db.select().from(items).where(eq(items.id, row!.id));
    expect(after!.enrichmentAttemptCount).toBe(1);
    expect(after!.teaser).toBe('A good teaser');
    expect(after!.imageKey).toBe(`${row!.id}.webp`);
  });

  it('caps a pending batch at the default 60-item limit', async () => {
    const [source] = await db
      .insert(sources)
      .values({ key: 'cap', name: 'Cap', url: 'https://cap.example' })
      .returning();
    await db.insert(items).values(
      Array.from({ length: 65 }, (_, i) => ({
        sourceId: source!.id,
        title: `Item ${i}`,
        url: `https://cap.example/${i}`,
        canonicalUrl: `https://cap.example/${i}`,
      })),
    );
    const fetched: string[] = [];
    await enrichSourcePending(source!.id, {
      fetcher: async (url) => {
        fetched.push(url);
        return { text: article, finalUrl: url };
      },
      save: async (id) => `${id}.webp`,
    });
    expect(fetched).toHaveLength(60);
    const stored = await db.select().from(items).where(eq(items.sourceId, source!.id));
    expect(stored.filter((r) => r.enrichmentAttemptCount === 1)).toHaveLength(60);
    expect(stored.filter((r) => r.enrichmentAttemptCount === 0)).toHaveLength(5);
  });

  it('bounds concurrent enrichment fetches to at most four workers', async () => {
    const rows = await seed(8);
    let active = 0;
    let maxActive = 0;
    await enrichItems(rows, {
      fetcher: async (url) => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, 10));
        active -= 1;
        return { text: article, finalUrl: url };
      },
      save: async (id) => `${id}.webp`,
    });
    expect(maxActive).toBeGreaterThan(0);
    expect(maxActive).toBeLessThanOrEqual(4);
  });

  const mergeBase = new Date('2026-12-20T10:00:00.000Z').getTime();
  const DAY = 86_400_000;
  const mergeOldImage = '00000000-0000-0000-0000-0000000000ab.webp';

  type MergeField = { savedAt: number; readAt: number };
  const mergeScenarios: {
    name: string;
    old: MergeField | null;
    next: MergeField | null;
    expected: MergeField | null;
  }[] = [
    { name: 'neither', old: null, next: null, expected: null },
    { name: 'old only', old: { savedAt: 1000, readAt: 4000 }, next: null, expected: { savedAt: 1000, readAt: 4000 } },
    { name: 'new only', old: null, next: { savedAt: 2000, readAt: 3000 }, expected: { savedAt: 2000, readAt: 3000 } },
    {
      name: 'both',
      old: { savedAt: 1000, readAt: 4000 },
      next: { savedAt: 2000, readAt: 3000 },
      expected: { savedAt: 1000, readAt: 3000 },
    },
  ];

  it.each(mergeScenarios)(
    'preserves the earliest per-user state when a redirect merges a "$name" item into its canonical',
    async (scenario) => {
      const [source] = await db
        .insert(sources)
        .values({ key: 'merge', name: 'Merge', url: 'https://merge.example/rss' })
        .returning();
      const canonicalUrl = 'https://merge.example/story/canonical';
      const [survivor] = await db
        .insert(items)
        .values({ sourceId: source!.id, title: 'Canonical story', url: canonicalUrl, canonicalUrl })
        .returning();
      const oldUrl = 'https://merge.example/story/old-slug';
      const [oldItem] = await db
        .insert(items)
        .values({ sourceId: source!.id, title: 'Old slug', url: oldUrl, canonicalUrl: oldUrl, imageKey: mergeOldImage })
        .returning();

      const mediaDir = path.resolve(process.env.MEDIA_DIR ?? 'tmp/test-media');
      mkdirSync(mediaDir, { recursive: true });
      writeFileSync(path.join(mediaDir, mergeOldImage), 'x');

      const users = [
        { id: 'merge-u1', offset: 0 },
        { id: 'merge-u2', offset: DAY },
      ];
      for (const u of users) {
        await db
          .insert(user)
          .values({ id: u.id, name: u.id, email: `${u.id}@example.com`, emailVerified: true });
        const at = (ms: number) => new Date(mergeBase + u.offset + ms);
        if (scenario.old) {
          await db
            .insert(userItemStates)
            .values({ userId: u.id, itemId: oldItem!.id, savedAt: at(scenario.old.savedAt), readAt: at(scenario.old.readAt) });
        }
        if (scenario.next) {
          await db
            .insert(userItemStates)
            .values({ userId: u.id, itemId: survivor!.id, savedAt: at(scenario.next.savedAt), readAt: at(scenario.next.readAt) });
        }
      }

      try {
        await enrichItems(
          [
            {
              id: oldItem!.id,
              sourceId: source!.id,
              url: oldItem!.url,
              canonicalUrl: oldItem!.canonicalUrl,
              title: oldItem!.title,
              teaser: null,
              imageKey: mergeOldImage,
            },
          ],
          {
            fetcher: async () => ({ text: article, finalUrl: canonicalUrl }),
            save: async () => 'never.webp',
          },
        );

        const remaining = await db.select().from(items).where(eq(items.sourceId, source!.id));
        expect(remaining).toHaveLength(1);
        expect(remaining[0]!.id).toBe(survivor!.id);

        const oldState = await db.select().from(userItemStates).where(eq(userItemStates.itemId, oldItem!.id));
        expect(oldState).toHaveLength(0);

        for (const u of users) {
          const at = (ms: number) => mergeBase + u.offset + ms;
          const rows = await db
            .select({ savedAt: userItemStates.savedAt, readAt: userItemStates.readAt })
            .from(userItemStates)
            .where(and(eq(userItemStates.userId, u.id), eq(userItemStates.itemId, survivor!.id)));
          if (!scenario.expected) {
            expect(rows).toHaveLength(0);
          } else {
            expect(rows).toHaveLength(1);
            expect(rows[0]!.savedAt!.getTime()).toBe(at(scenario.expected.savedAt));
            expect(rows[0]!.readAt!.getTime()).toBe(at(scenario.expected.readAt));
          }
        }

        expect(await mediaExists(mergeOldImage)).toBe(false);
      } finally {
        rmSync(path.join(mediaDir, mergeOldImage), { force: true });
      }
    },
  );

  it('locks the survivor row before merging state so two-hop chains serialize', async () => {
    const [source] = await db
      .insert(sources)
      .values({ key: 'hop', name: 'Hop', url: 'https://hop.example/rss' })
      .returning();
    const canonA = 'https://hop.example/story/a';
    const canonB = 'https://hop.example/story/b';
    const canonC = 'https://hop.example/story/c';
    const [a] = await db.insert(items).values({ sourceId: source!.id, title: 'A', url: canonA, canonicalUrl: canonA }).returning();
    const [b] = await db.insert(items).values({ sourceId: source!.id, title: 'B', url: canonB, canonicalUrl: canonB }).returning();
    await db.insert(items).values({ sourceId: source!.id, title: 'C', url: canonC, canonicalUrl: canonC });
    await db.insert(user).values({ id: 'hop-u1', name: 'One', email: 'hop-u1@example.com', emailVerified: true });
    await db.insert(subscriptions).values({ userId: 'hop-u1', sourceId: source!.id, displayMode: 'teaser' });
    await db
      .insert(userItemStates)
      .values({ userId: 'hop-u1', itemId: a!.id, savedAt: new Date('2026-12-20T10:00:00Z'), readAt: new Date('2026-12-20T11:00:00Z') });

    const lock = await holdItemLock(b!.id);
    const merge = enrichItems(
      [{ id: a!.id, sourceId: source!.id, url: a!.url, canonicalUrl: a!.canonicalUrl, title: a!.title, teaser: null, imageKey: null }],
      { fetcher: async () => ({ text: '<html></html>', finalUrl: canonB }), save: async () => null },
    );
    try {
      // The A→B merge must block on B's ITEM row lock (not merely the FK on the state insert).
      await waitForBlockedOn('%items%for update%');
    } finally {
      await lock.release();
    }
    await merge;

    const remaining = await db.select().from(items).where(eq(items.sourceId, source!.id));
    expect(remaining.map((r) => r.title).sort()).toEqual(['B', 'C']);
    const [bState] = await db
      .select({ savedAt: userItemStates.savedAt, readAt: userItemStates.readAt })
      .from(userItemStates)
      .where(and(eq(userItemStates.userId, 'hop-u1'), eq(userItemStates.itemId, b!.id)));
    expect(bState!.savedAt!.getTime()).toBe(new Date('2026-12-20T10:00:00Z').getTime());
    expect(bState!.readAt!.getTime()).toBe(new Date('2026-12-20T11:00:00Z').getTime());
  });

  it('retains the earliest user state across concurrent two-hop merges A→B and B→C', async () => {
    const [source] = await db
      .insert(sources)
      .values({ key: 'hop2', name: 'Hop2', url: 'https://hop2.example/rss' })
      .returning();
    const canonA = 'https://hop2.example/story/a';
    const canonB = 'https://hop2.example/story/b';
    const canonC = 'https://hop2.example/story/c';
    const [a] = await db.insert(items).values({ sourceId: source!.id, title: 'A', url: canonA, canonicalUrl: canonA }).returning();
    const [b] = await db.insert(items).values({ sourceId: source!.id, title: 'B', url: canonB, canonicalUrl: canonB }).returning();
    await db.insert(items).values({ sourceId: source!.id, title: 'C', url: canonC, canonicalUrl: canonC });
    await db.insert(user).values({ id: 'hop2-u1', name: 'One', email: 'hop2-u1@example.com', emailVerified: true });
    await db.insert(subscriptions).values({ userId: 'hop2-u1', sourceId: source!.id, displayMode: 'teaser' });

    const t1 = new Date('2026-12-20T10:00:00Z');
    const t2 = new Date('2026-12-20T11:00:00Z');
    const t3 = new Date('2026-12-20T12:00:00Z'); // B's later saved must not beat A's earlier
    await db.insert(userItemStates).values({ userId: 'hop2-u1', itemId: a!.id, savedAt: t1, readAt: t2 });
    await db.insert(userItemStates).values({ userId: 'hop2-u1', itemId: b!.id, savedAt: t3, readAt: null });

    const lock = await holdItemLock(b!.id);
    const gateA = gate();
    const gateB = gate();
    const merge = enrichItems(
      [
        { id: a!.id, sourceId: source!.id, url: a!.url, canonicalUrl: a!.canonicalUrl, title: a!.title, teaser: null, imageKey: null },
        { id: b!.id, sourceId: source!.id, url: b!.url, canonicalUrl: b!.canonicalUrl, title: b!.title, teaser: null, imageKey: null },
      ],
      {
        concurrency: 2,
        fetcher: async (url) => {
          if (url === canonA) await gateA.promise;
          else await gateB.promise;
          return { text: '<html></html>', finalUrl: url === canonA ? canonB : canonC };
        },
        save: async () => null,
      },
    );
    try {
      gateA.open();
      await waitForBlockedOn('%items%for update%', 1);
      gateB.open();
      await waitForBlockedOn('%items%for update%', 2);
    } finally {
      await lock.release();
    }
    await merge;

    const remaining = await db.select().from(items).where(eq(items.sourceId, source!.id));
    expect(remaining.map((r) => r.title)).toEqual(['C']);
    const [cState] = await db
      .select({ savedAt: userItemStates.savedAt, readAt: userItemStates.readAt })
      .from(userItemStates)
      .where(and(eq(userItemStates.userId, 'hop2-u1'), eq(userItemStates.itemId, remaining[0]!.id)));
    expect(cState!.savedAt!.getTime()).toBe(t1.getTime());
    expect(cState!.readAt!.getTime()).toBe(t2.getTime());
    const orphans = await db.select().from(userItemStates).where(eq(userItemStates.userId, 'hop2-u1'));
    expect(orphans).toHaveLength(1);
    expect(orphans[0]!.itemId).toBe(remaining[0]!.id);
  });
});
