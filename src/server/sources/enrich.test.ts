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
    expect(fetched.sort()).toEqual(['https://cnn.example/no-image', 'https://cnn.example/no-teaser']);
    expect(saved.sort()).toEqual([rows[1]!.id, rows[2]!.id].sort());
    const stored = await db.select().from(items).orderBy(items.title);
    expect(stored.every((row) => row.teaser !== null && row.imageKey !== null)).toBe(true);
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
