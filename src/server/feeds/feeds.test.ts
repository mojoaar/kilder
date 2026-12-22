import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { GET } from '@/app/feeds/[token]/[format]/route';
import { closeDb, db } from '@/server/db';
import { items, sources, subscriptions, user } from '@/server/db/schema';
import { getFeedToken } from '@/server/feeds/tokens';
import { resetDb } from '@/test/db';

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await closeDb();
});

describe('GET /feeds/[token]/[format]', () => {
  it('filters personal RSS and Atom feeds by ?tag, ?source, and ?q and preserves self URLs', async () => {
    await db.insert(user).values({
      id: 'feed-u1',
      name: 'Feed User',
      email: 'feed-u1@example.com',
      emailVerified: true,
    });
    const token = await getFeedToken('feed-u1');
    const [dr, bbc] = await db
      .insert(sources)
      .values([
        { key: 'dr', name: 'DR', url: 'https://dr.dk/rss' },
        { key: 'bbc', name: 'BBC', url: 'https://bbc.co.uk/rss' },
      ])
      .returning();

    await db.insert(subscriptions).values([
      { userId: 'feed-u1', sourceId: dr!.id, displayMode: 'teaser', tags: ['dk'] },
      { userId: 'feed-u1', sourceId: bbc!.id, displayMode: 'teaser', tags: ['world'] },
    ]);

    await db.insert(items).values([
      {
        sourceId: dr!.id,
        title: 'DR headline with specificword',
        url: 'https://dr.dk/a1',
        canonicalUrl: 'https://dr.dk/a1',
        publishedAt: new Date('2026-12-22T10:00:00Z'),
      },
      {
        sourceId: bbc!.id,
        title: 'BBC global dispatch',
        url: 'https://bbc.co.uk/b1',
        canonicalUrl: 'https://bbc.co.uk/b1',
        publishedAt: new Date('2026-12-22T11:00:00Z'),
      },
    ]);

    const rssByTag = await GET(new Request(`http://localhost:3000/feeds/${token}/rss.xml?tag=dk`), {
      params: Promise.resolve({ token, format: 'rss.xml' }),
    });
    expect(rssByTag.status).toBe(200);
    const rssByTagBody = await rssByTag.text();
    expect(rssByTagBody).toContain('DR headline with specificword');
    expect(rssByTagBody).not.toContain('BBC global dispatch');
    expect(rssByTagBody).toContain(`/feeds/${token}/rss.xml?tag=dk`);

    const atomBySource = await GET(
      new Request(`http://localhost:3000/feeds/${token}/atom.xml?source=bbc`),
      { params: Promise.resolve({ token, format: 'atom.xml' }) },
    );
    expect(atomBySource.status).toBe(200);
    const atomBySourceBody = await atomBySource.text();
    expect(atomBySourceBody).toContain('BBC global dispatch');
    expect(atomBySourceBody).not.toContain('DR headline with specificword');
    expect(atomBySourceBody).toContain(`/feeds/${token}/atom.xml?source=bbc`);

    const rssByQuery = await GET(
      new Request(`http://localhost:3000/feeds/${token}/rss.xml?q=specificword`),
      { params: Promise.resolve({ token, format: 'rss.xml' }) },
    );
    expect(rssByQuery.status).toBe(200);
    const rssByQueryBody = await rssByQuery.text();
    expect(rssByQueryBody).toContain('DR headline with specificword');
    expect(rssByQueryBody).not.toContain('BBC global dispatch');
    expect(rssByQueryBody).toContain(`/feeds/${token}/rss.xml?q=specificword`);

    const invalid = await GET(
      new Request(`http://localhost:3000/feeds/${token}/rss.xml?q=${'x'.repeat(101)}`),
      { params: Promise.resolve({ token, format: 'rss.xml' }) },
    );
    expect(invalid.status).toBe(400);
  });
});
