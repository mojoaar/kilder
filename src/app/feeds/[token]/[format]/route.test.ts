import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { items, sources, user } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { upsertSubscription } from '@/server/subscriptions/service';
import { getFeedToken, regenerateFeedToken } from '@/server/feeds/tokens';
import { GET } from './route';

function call(token: string, format: string, query = '', headers: Record<string, string> = {}) {
  return GET(new Request(`http://localhost/feeds/${token}/${format}${query}`, { headers }), {
    params: Promise.resolve({ token, format }),
  });
}

describe('feed route', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
  });
  afterAll(async () => {
    await closeDb();
  });

  async function setup() {
    await db.insert(user).values({ id: 'user-1', name: 'Test', email: 't@example.test', locale: 'da' });
    const [dr, tv2] = await db
      .insert(sources)
      .values([
        { key: 'dr', name: 'DR', url: 'https://dr.dk' },
        { key: 'tv2', name: 'TV2', url: 'https://tv2.dk' },
      ])
      .returning();
    await db.insert(items).values([
      { sourceId: dr!.id, title: 'Subscribed story', url: 'https://dr.dk/1', canonicalUrl: 'https://dr.dk/1', firstSeenAt: new Date() },
      { sourceId: tv2!.id, title: 'Hidden story', url: 'https://tv2.dk/1', canonicalUrl: 'https://tv2.dk/1', firstSeenAt: new Date() },
    ]);
    await upsertSubscription('user-1', dr!.id);
    return getFeedToken('user-1');
  }

  it('serves RSS and Atom for subscribed sources only', async () => {
    const token = await setup();
    const rss = await call(token, 'rss.xml');
    expect(rss.status).toBe(200);
    expect(rss.headers.get('content-type')).toBe('application/rss+xml; charset=utf-8');
    expect(rss.headers.get('cache-control')).toBe('private, max-age=300');
    const rssBody = await rss.text();
    expect(rssBody).toContain('Subscribed story');
    expect(rssBody).not.toContain('Hidden story');

    const atom = await call(token, 'atom.xml');
    expect(atom.status).toBe(200);
    expect(atom.headers.get('content-type')).toBe('application/atom+xml; charset=utf-8');
    expect(await atom.text()).toContain('Subscribed story');
  });

  it('supports source/tag filters, ETag and 304 responses', async () => {
    const token = await setup();
    const tv2 = await db.select().from(sources);
    const tv2Id = tv2.find((s) => s.key === 'tv2')!.id;
    await upsertSubscription('user-1', tv2Id, 'teaser', ['weather']);

    const weather = await call(token, 'rss.xml', '?tag=weather');
    expect(weather.status).toBe(200);
    const weatherBody = await weather.text();
    expect(weatherBody).toContain('Hidden story');
    expect(weatherBody).not.toContain('Subscribed story');

    const searched = await call(token, 'rss.xml', '?q=Hidden');
    expect(searched.status).toBe(200);
    const searchedBody = await searched.text();
    expect(searchedBody).toContain('Hidden story');
    expect(searchedBody).not.toContain('Subscribed story');

    const drOnly = await call(token, 'rss.xml', '?source=dr');
    expect(drOnly.status).toBe(200);
    const drBody = await drOnly.text();
    expect(drBody).toContain('Subscribed story');
    expect(drBody).not.toContain('Hidden story');

    const first = await call(token, 'rss.xml');
    const etag = first.headers.get('etag');
    expect(etag).toBeTruthy();
    const second = await call(token, 'rss.xml', '', { 'if-none-match': etag! });
    expect(second.status).toBe(304);
    expect(await second.text()).toBe('');
  });

  it('keeps bodies, updated timestamps and ETags stable across clock advances for unchanged RSS and Atom', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-23T10:00:00.000Z'));
      const token = await setup();
      for (const format of ['rss.xml', 'atom.xml'] as const) {
        const first = await call(token, format);
        expect(first.status).toBe(200);
        const firstBody = await first.text();
        const firstEtag = first.headers.get('etag');
        expect(firstEtag).toBeTruthy();
        expect(firstBody).toContain(
          format === 'rss.xml' ? 'Wed, 23 Dec 2026 10:00:00 GMT' : '2026-12-23T10:00:00.000Z',
        );

        vi.setSystemTime(new Date('2026-12-23T10:00:02.000Z'));
        const second = await call(token, format);
        expect(second.status).toBe(200);
        expect(await second.text()).toBe(firstBody);
        expect(second.headers.get('etag')).toBe(firstEtag);
        expect(second.headers.get('cache-control')).toBe('private, max-age=300');

        const notModified = await call(token, format, '', { 'if-none-match': firstEtag! });
        expect(notModified.status).toBe(304);
        expect(await notModified.text()).toBe('');
        expect(notModified.headers.get('etag')).toBe(firstEtag);
        expect(notModified.headers.get('cache-control')).toBe('private, max-age=300');
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders deterministic empty RSS and Atom feeds across clock advances', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-23T10:00:00.000Z'));
      await db.insert(user).values({ id: 'empty-user', name: 'Empty', email: 'e@example.test' });
      const token = await getFeedToken('empty-user');
      for (const format of ['rss.xml', 'atom.xml'] as const) {
        const first = await call(token, format);
        expect(first.status).toBe(200);
        const firstBody = await first.text();
        const firstEtag = first.headers.get('etag');
        expect(firstBody).toContain(
          format === 'rss.xml' ? 'Thu, 01 Jan 1970 00:00:00 GMT' : '1970-01-01T00:00:00.000Z',
        );

        vi.setSystemTime(new Date('2026-12-23T10:00:03.000Z'));
        const second = await call(token, format);
        expect(second.status).toBe(200);
        expect(await second.text()).toBe(firstBody);
        expect(second.headers.get('etag')).toBe(firstEtag);
        const notModified = await call(token, format, '', { 'if-none-match': firstEtag! });
        expect(notModified.status).toBe(304);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('changes ETag and returns 200 when content or the newest firstSeenAt changes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-23T10:00:00.000Z'));
      const token = await setup();
      const initial: Record<string, { body: string; etag: string }> = {};
      for (const format of ['rss.xml', 'atom.xml'] as const) {
        const response = await call(token, format);
        expect(response.status).toBe(200);
        initial[format] = { body: await response.text(), etag: response.headers.get('etag')! };
      }

      await db.update(items).set({ title: 'Changed story' }).where(eq(items.title, 'Subscribed story'));
      for (const format of ['rss.xml', 'atom.xml'] as const) {
        const changed = await call(token, format, '', { 'if-none-match': initial[format]!.etag });
        expect(changed.status).toBe(200);
        const changedBody = await changed.text();
        expect(changedBody).toContain('Changed story');
        expect(changedBody).not.toBe(initial[format]!.body);
        expect(changed.headers.get('etag')).not.toBe(initial[format]!.etag);
        initial[format] = { body: changedBody, etag: changed.headers.get('etag')! };
      }

      const drId = await db
        .select({ id: sources.id })
        .from(sources)
        .where(eq(sources.key, 'dr'))
        .then((rows) => rows[0]!.id);
      await db.insert(items).values({
        sourceId: drId,
        title: 'Newer story',
        url: 'https://dr.dk/2',
        canonicalUrl: 'https://dr.dk/2',
        publishedAt: new Date('2026-12-20T00:00:00.000Z'),
        firstSeenAt: new Date('2026-12-23T10:00:05.000Z'),
      });
      for (const format of ['rss.xml', 'atom.xml'] as const) {
        const newer = await call(token, format, '', { 'if-none-match': initial[format]!.etag });
        expect(newer.status).toBe(200);
        const newerBody = await newer.text();
        expect(newerBody).toContain('Newer story');
        expect(newerBody).not.toBe(initial[format]!.body);
        expect(newer.headers.get('etag')).not.toBe(initial[format]!.etag);
        expect(newerBody).toContain(
          format === 'rss.xml' ? 'Wed, 23 Dec 2026 10:00:05 GMT' : '2026-12-23T10:00:05.000Z',
        );
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('returns 404 for old tokens and bad formats', async () => {
    const oldToken = await setup();
    await regenerateFeedToken('user-1');
    expect((await call(oldToken, 'rss.xml')).status).toBe(404);
    const fresh = await getFeedToken('user-1');
    expect((await call(fresh, 'json')).status).toBe(404);
    expect((await call('garbage', 'rss.xml')).status).toBe(404);
  });
});
