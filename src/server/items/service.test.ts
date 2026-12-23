import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import dc from 'node:diagnostics_channel';
import { closeDb, db } from '@/server/db';
import { items, sources, user } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { setSubscriptionTags, upsertSubscription } from '../subscriptions/service';
import { ApiError } from '../api/http';
import { setItemState } from './state';
import { getItem, listFeedItems, listItems } from './service';

const USER = 'user-1';

/** Captures the SQL text of every statement the postgres driver runs during `fn`. */
async function captureQueries(fn: () => Promise<unknown>): Promise<string[]> {
  const channel = dc.tracingChannel('postgres:query');
  const queries: string[] = [];
  const onStart = (msg: unknown) => {
    const q = (msg as { query?: unknown } | null)?.query;
    if (typeof q === 'string') queries.push(q);
  };
  channel.start.subscribe(onStart);
  try {
    await fn();
  } finally {
    channel.start.unsubscribe(onStart);
  }
  return queries;
}

describe('items service', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
    await db.insert(user).values({ id: USER, name: 'U', email: 'u@example.test', emailVerified: true });
  });
  afterAll(async () => {
    await closeDb();
  });

  async function setup() {
    const [dr, tv2] = await db
      .insert(sources)
      .values([
        { key: 'dr', name: 'DR', url: 'https://dr.dk' },
        { key: 'tv2', name: 'TV2', url: 'https://tv2.dk' },
      ])
      .returning();
    const base = new Date('2026-12-20T10:00:00Z').getTime();
    const rows = await db
      .insert(items)
      .values([
        { sourceId: dr!.id, title: 'Danish climate news', url: 'https://dr.dk/1', canonicalUrl: 'https://dr.dk/1', teaser: 'A teaser', imageKey: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.webp', firstSeenAt: new Date(base + 3000) },
        { sourceId: dr!.id, title: 'Second DR story', url: 'https://dr.dk/2', canonicalUrl: 'https://dr.dk/2', firstSeenAt: new Date(base + 2000) },
        { sourceId: dr!.id, title: 'Third DR story', url: 'https://dr.dk/3', canonicalUrl: 'https://dr.dk/3', firstSeenAt: new Date(base + 1000) },
        { sourceId: tv2!.id, title: 'TV2 weather', url: 'https://tv2.dk/1', canonicalUrl: 'https://tv2.dk/1', teaser: 'Rain expected', firstSeenAt: new Date(base + 1500) },
        { sourceId: tv2!.id, title: 'TV2 sport', url: 'https://tv2.dk/2', canonicalUrl: 'https://tv2.dk/2', firstSeenAt: new Date(base) },
      ])
      .returning();
    return { dr: dr!, tv2: tv2!, rows };
  }

  it('lists only items from sources the user subscribes to, newest first', async () => {
    const { dr, rows } = await setup();
    await upsertSubscription(USER, dr.id);
    const result = await listItems({ userId: USER });
    expect(result.data.map((i) => i.id)).toEqual([rows[0]!.id, rows[1]!.id, rows[2]!.id]);
    expect(result.nextCursor).toBeNull();
    expect(result.data[0]).toMatchObject({
      sourceKey: 'dr',
      sourceName: 'DR',
      displayMode: 'teaser',
      imageUrl: `${process.env.APP_URL}/api/media/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.webp`,
    });
    expect(typeof result.data[0]!.firstSeenAt).toBe('string');
  });

  it('applies displayMode per subscription', async () => {
    const { dr } = await setup();
    await upsertSubscription(USER, dr.id, 'teaser');
    const result = await listItems({ userId: USER, sourceKey: 'dr' });
    expect(result.data.every((i) => i.displayMode === 'teaser')).toBe(true);
  });

  it('dedupes the same canonical URL across subscribed sources before pagination', async () => {
    const { dr, tv2 } = await setup();
    await upsertSubscription(USER, dr.id);
    await upsertSubscription(USER, tv2.id);
    await db.insert(items).values([
      {
        sourceId: dr.id,
        title: 'Shared story from DR',
        url: 'https://shared.example/story',
        canonicalUrl: 'https://shared.example/story',
        firstSeenAt: new Date('2026-12-20T10:00:10Z'),
      },
      {
        sourceId: tv2.id,
        title: 'Shared story from TV2',
        url: 'https://shared.example/story',
        canonicalUrl: 'https://shared.example/story',
        firstSeenAt: new Date('2026-12-20T10:00:09Z'),
      },
    ]);
    const all = await listItems({ userId: USER, includeTotal: true, limit: 3 });
    expect(all.data.map((i) => i.title)).toEqual([
      'Shared story from DR',
      'Danish climate news',
      'Second DR story',
    ]);
    expect(all.total).toBe(6);
    const page2 = await listItems({ userId: USER, includeTotal: true, limit: 3, cursor: all.nextCursor! });
    expect(page2.data.map((i) => i.title)).not.toContain('Shared story from TV2');
    expect([...all.data, ...page2.data]).toHaveLength(6);
    const relevance = await listItems({ userId: USER, q: 'shared', order: 'relevance', includeTotal: true });
    expect(relevance.data).toHaveLength(1);
    expect(relevance.total).toBe(1);
  });

  it('filters by source, q and since', async () => {
    const { dr, tv2 } = await setup();
    await upsertSubscription(USER, dr.id);
    await upsertSubscription(USER, tv2.id);

    const tv2Items = await listItems({ userId: USER, sourceKey: 'tv2' });
    expect(tv2Items.data.map((i) => i.title)).toEqual(['TV2 weather', 'TV2 sport']);

    const climate = await listItems({ userId: USER, q: 'CLIMATE' });
    expect(climate.data.map((i) => i.title)).toEqual(['Danish climate news']);

    const teaserMatch = await listItems({ userId: USER, q: 'rain' });
    expect(teaserMatch.data.map((i) => i.title)).toEqual(['TV2 weather']);

    const since = await listItems({ userId: USER, since: new Date('2026-12-20T10:00:01.500Z') });
    expect(since.data.map((i) => i.title)).toEqual(['Danish climate news', 'Second DR story', 'TV2 weather']);
  });

  it('searches with full text and substring matching', async () => {
    const { dr, tv2 } = await setup();
    await upsertSubscription(USER, dr.id);
    await upsertSubscription(USER, tv2.id);
    expect((await listItems({ userId: USER, q: 'climate' })).data.map((i) => i.title)).toEqual(['Danish climate news']);
    expect((await listItems({ userId: USER, q: 'sport' })).data.map((i) => i.title)).toEqual(['TV2 sport']);
    expect((await listItems({ userId: USER, q: 'clim' })).data.map((i) => i.title)).toEqual(['Danish climate news']);
    expect((await listItems({ userId: USER, q: 'rain' })).data.map((i) => i.title)).toEqual(['TV2 weather']);
    expect((await listItems({ userId: USER, q: '"quoted" OR -' })).data).toEqual([]);
  });

  it('ranks by relevance when requested and paginates with a relevance cursor', async () => {
    const { dr } = await setup();
    await upsertSubscription(USER, dr.id);
    const ranked = await listItems({ userId: USER, q: 'climate', order: 'relevance' });
    expect(ranked.data[0]!.title).toBe('Danish climate news');

    const bySourceName = await listItems({ userId: USER, q: 'DR', order: 'relevance' });
    expect(bySourceName.data.length).toBeGreaterThanOrEqual(3);

    const first = await listItems({ userId: USER, q: 'story', order: 'relevance', limit: 1 });
    expect(first.nextCursor).toBeTruthy();
    const second = await listItems({ userId: USER, q: 'story', order: 'relevance', limit: 1, cursor: first.nextCursor! });
    expect(second.data[0]!.id).not.toBe(first.data[0]!.id);
    await expect(listItems({ userId: USER, order: 'relevance' })).rejects.toMatchObject({ status: 400, code: 'invalid_input' });
    await expect(listItems({ userId: USER, q: 'story', order: 'relevance', cursor: 'r|NaN|x|y' })).rejects.toMatchObject({ status: 400, code: 'invalid_cursor' });
  });

  it('returns an empty list for unsubscribed or unknown sources', async () => {
    const { dr } = await setup();
    await upsertSubscription(USER, dr.id);
    expect((await listItems({ userId: USER, sourceKey: 'tv2' })).data).toEqual([]);
    expect((await listItems({ userId: USER, sourceKey: 'nope' })).data).toEqual([]);
  });

  it('paginates with a cursor without duplicates until nextCursor is null', async () => {
    const { dr, tv2 } = await setup();
    await upsertSubscription(USER, dr.id);
    await upsertSubscription(USER, tv2.id);
    const seen: string[] = [];
    let cursor: string | undefined;
    let pages = 0;
    for (;;) {
      const page = await listItems({ userId: USER, limit: 2, cursor });
      seen.push(...page.data.map((i) => i.id));
      pages++;
      if (!page.nextCursor) break;
      cursor = page.nextCursor;
    }
    expect(pages).toBe(3);
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
  });

  it('orders and paginates by the date shown on the card (publishedAt, else firstSeenAt)', async () => {
    const { dr, tv2 } = await setup();
    await upsertSubscription(USER, dr.id);
    await upsertSubscription(USER, tv2.id);
    // Newest firstSeenAt but oldest publishedAt must sort last, matching the displayed time.
    const base = new Date('2026-12-20T10:00:00Z');
    const [oldPublished] = await db
      .insert(items)
      .values({
        sourceId: dr.id,
        title: 'Old article scraped late',
        url: 'https://dr.dk/old-published',
        canonicalUrl: 'https://dr.dk/old-published',
        firstSeenAt: new Date(base.getTime() + 4000),
        publishedAt: new Date(base.getTime() - 3600_000),
      })
      .returning();
    const newest = await listItems({ userId: USER });
    expect(newest.data[0]!.title).toBe('Danish climate news');
    expect(newest.data[newest.data.length - 1]!.title).toBe('Old article scraped late');

    const oldest = await listItems({ userId: USER, order: 'asc' });
    expect(oldest.data[0]!.id).toBe(oldPublished!.id);

    const page1 = await listItems({ userId: USER, limit: 2 });
    const page2 = await listItems({ userId: USER, limit: 2, cursor: page1.nextCursor! });
    const page3 = await listItems({ userId: USER, limit: 2, cursor: page2.nextCursor! });
    const seen = [...page1.data, ...page2.data, ...page3.data].map((i) => i.id);
    expect(new Set(seen).size).toBe(6);
    expect(seen[seen.length - 1]).toBe(oldPublished!.id);
  });

  it('sorts oldest first and paginates in that order', async () => {
    const { dr, tv2 } = await setup();
    await upsertSubscription(USER, dr.id);
    await upsertSubscription(USER, tv2.id);
    const first = await listItems({ userId: USER, order: 'asc' });
    expect(first.data.map((i) => i.title)).toEqual([
      'TV2 sport',
      'Third DR story',
      'TV2 weather',
      'Second DR story',
      'Danish climate news',
    ]);
    const page1 = await listItems({ userId: USER, order: 'asc', limit: 2 });
    const page2 = await listItems({ userId: USER, order: 'asc', limit: 2, cursor: page1.nextCursor! });
    const page3 = await listItems({ userId: USER, order: 'asc', limit: 2, cursor: page2.nextCursor! });
    expect([...page1.data, ...page2.data, ...page3.data].map((i) => i.id)).toEqual(
      first.data.map((i) => i.id),
    );
    expect(page3.nextCursor).toBeNull();
  });

  it('supports offset pagination for page links', async () => {
    const { dr, tv2 } = await setup();
    await upsertSubscription(USER, dr.id);
    await upsertSubscription(USER, tv2.id);
    const all = await listItems({ userId: USER });
    const page1 = await listItems({ userId: USER, limit: 2, offset: 0 });
    const page2 = await listItems({ userId: USER, limit: 2, offset: 2 });
    const page3 = await listItems({ userId: USER, limit: 2, offset: 4 });
    expect(page1.data.map((i) => i.id)).toEqual(all.data.slice(0, 2).map((i) => i.id));
    expect(page2.data.map((i) => i.id)).toEqual(all.data.slice(2, 4).map((i) => i.id));
    expect(page3.data.map((i) => i.id)).toEqual(all.data.slice(4).map((i) => i.id));
    expect(page3.nextCursor).toBeNull();
  });

  it('filters items by source tag', async () => {
    const { dr, tv2 } = await setup();
    await upsertSubscription(USER, dr.id);
    await upsertSubscription(USER, tv2.id);
    await setSubscriptionTags(USER, dr.id, ['denmark']);
    await setSubscriptionTags(USER, tv2.id, ['weather']);
    expect((await listItems({ userId: USER, tag: 'denmark' })).data.map((i) => i.title)).toEqual([
      'Danish climate news',
      'Second DR story',
      'Third DR story',
    ]);
    expect((await listItems({ userId: USER, tag: 'weather' })).data.map((i) => i.title)).toEqual([
      'TV2 weather',
      'TV2 sport',
    ]);
    expect((await listItems({ userId: USER, tag: 'unknown' })).data).toEqual([]);
  });

  it('paginates relevance search results across distinct and tied fractional ranks without skips or duplicates', async () => {
    const [dr] = await db
      .insert(sources)
      .values({ key: 'dr', name: 'DR', url: 'https://dr.dk' })
      .returning();
    await upsertSubscription(USER, dr!.id);
    await db.insert(items).values([
      {
        sourceId: dr!.id,
        title: 'climate filler1 filler2 news',
        url: 'https://dr.dk/tie-older',
        canonicalUrl: 'https://dr.dk/tie-older',
        firstSeenAt: new Date('2026-12-21T01:00:00Z'),
      },
      {
        sourceId: dr!.id,
        title: 'climate filler1 filler2 news',
        url: 'https://dr.dk/tie-newer',
        canonicalUrl: 'https://dr.dk/tie-newer',
        firstSeenAt: new Date('2026-12-21T02:00:00Z'),
      },
      {
        sourceId: dr!.id,
        title: 'climate news climate news',
        url: 'https://dr.dk/top',
        canonicalUrl: 'https://dr.dk/top',
        firstSeenAt: new Date('2026-12-21T00:30:00Z'),
      },
    ]);

    const seen: string[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < 5; i++) {
      const page = await listItems({
        userId: USER,
        q: 'climate news',
        order: 'relevance',
        limit: 1,
        cursor,
      });
      seen.push(...page.data.map((row) => row.url));
      if (!page.nextCursor) break;
      cursor = page.nextCursor;
    }

    expect(seen).toEqual([
      'https://dr.dk/top',
      'https://dr.dk/tie-newer',
      'https://dr.dk/tie-older',
    ]);
  });

  it('rejects an invalid cursor with ApiError 400', async () => {
    await setup();
    await expect(listItems({ userId: USER, cursor: 'garbage' })).rejects.toMatchObject({
      status: 400,
      code: 'invalid_cursor',
    });
    await expect(listItems({ userId: USER, cursor: 'garbage' })).rejects.toBeInstanceOf(ApiError);
  });

  it('rejects crafted UUID-shaped cursors, non-canonical dates and empty cursors with 400', async () => {
    await setup();
    const crafted = Buffer.from('2026-12-21T00:00:00.000Z|------------------------------------').toString('base64url');
    const looseDate = Buffer.from('2026-12-21T00:00:00Z|00000000-0000-0000-0000-000000000000').toString('base64url');
    const notDate = Buffer.from('not-a-date|00000000-0000-0000-0000-000000000000').toString('base64url');
    for (const cursor of [crafted, looseDate, notDate, '']) {
      await expect(listItems({ userId: USER, cursor })).rejects.toMatchObject({
        status: 400,
        code: 'invalid_cursor',
      });
    }
  });

  it('getItem returns an item only when its source is subscribed', async () => {
    const { dr, rows } = await setup();
    await upsertSubscription(USER, dr.id);
    expect((await getItem(USER, rows[0]!.id))?.title).toBe('Danish climate news');
    expect(await getItem(USER, rows[3]!.id)).toBeNull();
    expect(await getItem(USER, 'not-a-uuid')).toBeNull();
    expect(await getItem('someone-else', rows[0]!.id)).toBeNull();
  });

  it('listFeedItems returns items from subscribed sources', async () => {
    const { tv2 } = await setup();
    await upsertSubscription(USER, tv2.id);
    const feed = await listFeedItems(USER);
    expect(feed.map((i) => i.title)).toEqual(['TV2 weather', 'TV2 sport']);
  });

  it('keeps read state canonical across duplicate stories through unread-only pagination', async () => {
    const [dr, tv2] = await db
      .insert(sources)
      .values([
        { key: 'canon-dr', name: 'DR', url: 'https://canon-dr.dk' },
        { key: 'canon-tv2', name: 'TV2', url: 'https://canon-tv2.dk' },
      ])
      .returning();
    await upsertSubscription(USER, dr!.id);
    await upsertSubscription(USER, tv2!.id);

    const base = new Date('2026-12-20T10:00:00Z').getTime();
    await db.insert(items).values([
      { sourceId: dr!.id, title: 'Regular A', url: 'https://x/ra', canonicalUrl: 'https://x/ra', firstSeenAt: new Date(base + 5000) },
      { sourceId: dr!.id, title: 'Regular B', url: 'https://x/rb', canonicalUrl: 'https://x/rb', firstSeenAt: new Date(base + 4000) },
      { sourceId: tv2!.id, title: 'Regular C', url: 'https://x/rc', canonicalUrl: 'https://x/rc', firstSeenAt: new Date(base + 3000) },
    ]);
    const shared = await db
      .insert(items)
      .values([
        { sourceId: dr!.id, title: 'Shared DR', url: 'https://shared/story', canonicalUrl: 'https://shared/story', firstSeenAt: new Date(base + 2000) },
        { sourceId: tv2!.id, title: 'Shared TV2', url: 'https://shared/story', canonicalUrl: 'https://shared/story', firstSeenAt: new Date(base + 1000) },
      ])
      .returning();

    // Marking the representative read clears the canonical group; unread-only shows only the regulars.
    await setItemState(USER, shared[0]!.id, { read: true });
    const readPage = await listItems({ userId: USER, unreadOnly: true, includeTotal: true });
    expect(readPage.total).toBe(3);
    expect(readPage.data.map((i) => i.title)).toEqual(['Regular A', 'Regular B', 'Regular C']);

    // Marking the sibling unread flips the group; the shared story appears exactly once across pages.
    await setItemState(USER, shared[1]!.id, { read: false });
    const seen: string[] = [];
    let cursor: string | undefined;
    for (;;) {
      const page = await listItems({ userId: USER, unreadOnly: true, limit: 2, cursor });
      seen.push(...page.data.map((i) => i.title));
      if (!page.nextCursor) break;
      cursor = page.nextCursor;
    }
    expect(seen).toHaveLength(4);
    expect(new Set(seen).size).toBe(4);
    expect(seen).toContain('Shared DR');
    expect(seen).not.toContain('Shared TV2');
  });

  it('includeTotal counts one canonical per duplicate group, matching deduped rows', async () => {
    const { dr, tv2 } = await setup();
    await upsertSubscription(USER, dr.id);
    await upsertSubscription(USER, tv2.id);
    await db.insert(items).values([
      { sourceId: dr.id, title: 'Shared DR', url: 'https://dr.dk/shared', canonicalUrl: 'https://shared/story', firstSeenAt: new Date('2026-12-20T10:00:10Z') },
      { sourceId: tv2.id, title: 'Shared TV2', url: 'https://tv2.dk/shared', canonicalUrl: 'https://shared/story', firstSeenAt: new Date('2026-12-20T10:00:09Z') },
    ]);
    const { data, total } = await listItems({ userId: USER, includeTotal: true });
    expect(total).toBe(6); // 5 unique setup items + 1 shared canonical group
    expect(data).toHaveLength(6);
    expect(data.map((i) => i.title)).not.toContain('Shared TV2');
  });

  it('includeTotal is scoped to the requesting user', async () => {
    const { dr, tv2 } = await setup();
    await upsertSubscription(USER, dr.id);
    await db.insert(user).values({ id: 'user-2', name: 'U2', email: 'u2@example.test', emailVerified: true });
    await upsertSubscription('user-2', tv2.id);
    const mine = await listItems({ userId: USER, includeTotal: true });
    const other = await listItems({ userId: 'user-2', includeTotal: true });
    expect(mine.total).toBe(3);
    expect(other.total).toBe(2);
  });

  it('savedOnly + includeTotal counts distinct saved canonical rows', async () => {
    const { dr, tv2, rows } = await setup();
    await upsertSubscription(USER, dr.id);
    await upsertSubscription(USER, tv2.id);
    await setItemState(USER, rows[0]!.id, { saved: true });
    await setItemState(USER, rows[3]!.id, { saved: true });
    const result = await listItems({ userId: USER, savedOnly: true, includeTotal: true });
    expect(result.total).toBe(2);
    expect(result.data).toHaveLength(2);
  });

  it('unreadOnly + includeTotal counts distinct unread canonical rows', async () => {
    const { dr, rows } = await setup();
    await upsertSubscription(USER, dr.id);
    await setItemState(USER, rows[0]!.id, { read: true });
    const result = await listItems({ userId: USER, unreadOnly: true, includeTotal: true });
    expect(result.total).toBe(2);
    expect(result.data).toHaveLength(2);
  });

  it('includeTotal honors source, tag, q and since filters', async () => {
    const { dr, tv2 } = await setup();
    await upsertSubscription(USER, dr.id);
    await upsertSubscription(USER, tv2.id);
    await setSubscriptionTags(USER, dr.id, ['denmark']);
    expect((await listItems({ userId: USER, sourceKey: 'tv2', includeTotal: true })).total).toBe(2);
    expect((await listItems({ userId: USER, tag: 'denmark', includeTotal: true })).total).toBe(3);
    expect((await listItems({ userId: USER, q: 'climate', includeTotal: true })).total).toBe(1);
    expect(
      (await listItems({ userId: USER, since: new Date('2026-12-20T10:00:01.500Z'), includeTotal: true })).total,
    ).toBe(3);
  });

  it('runs one ranking query plus one count-distinct total without re-ranking', async () => {
    const { dr, tv2 } = await setup();
    await upsertSubscription(USER, dr.id);
    await upsertSubscription(USER, tv2.id);
    const queries = await captureQueries(() => listItems({ userId: USER, includeTotal: true }));
    expect(queries.filter((q) => q.includes('row_number()'))).toHaveLength(1);
    const counts = queries.filter((q) => /count\s*\(\s*distinct/i.test(q));
    expect(counts).toHaveLength(1);
    expect(counts[0]).not.toContain('row_number()');
  });

  it('omits the count query (and total) when includeTotal is false', async () => {
    const { dr } = await setup();
    await upsertSubscription(USER, dr.id);
    const queries = await captureQueries(async () => {
      const result = await listItems({ userId: USER });
      expect(result.total).toBeNull();
      return result;
    });
    expect(queries.some((q) => /count\s*\(\s*distinct/i.test(q))).toBe(false);
    expect(queries.filter((q) => q.includes('row_number()'))).toHaveLength(1);
  });
});
