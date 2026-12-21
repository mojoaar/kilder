import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { items, sources } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { enrichItems, enrichSourcePending, extractMetadata } from './enrich';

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
    expect(extractMetadata(html, 'https://news.example/')).toEqual({ teaser: null, imageUrl: null });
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
      fetcher: async () => ({ text: article, finalUrl: 'https://dr.dk/0' }),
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
});
