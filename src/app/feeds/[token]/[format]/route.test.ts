import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db } from '@/server/db';
import { items, sources, user } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { upsertSubscription } from '@/server/subscriptions/service';
import { getFeedToken, regenerateFeedToken } from '@/server/feeds/tokens';
import { GET } from './route';

function call(token: string, format: string) {
  return GET(new Request(`http://localhost/feeds/${token}/${format}`), {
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

  it('returns 404 for old tokens and bad formats', async () => {
    const oldToken = await setup();
    await regenerateFeedToken('user-1');
    expect((await call(oldToken, 'rss.xml')).status).toBe(404);
    const fresh = await getFeedToken('user-1');
    expect((await call(fresh, 'json')).status).toBe(404);
    expect((await call('garbage', 'rss.xml')).status).toBe(404);
  });
});
