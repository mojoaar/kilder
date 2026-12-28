import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db } from '@/server/db';
import { items, sources, user } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { resetRateLimits } from './rate-limit';
import { createApiToken, type Scope } from './token';
import { getMe } from './endpoints/me';
import { getSources } from './endpoints/sources';
import { deleteSubscription, getSubscriptions, putSubscription } from './endpoints/subscriptions';
import { getItemById, getItems, postItemsRead, putItemState } from './endpoints/items';
import { GET as meRoute, OPTIONS as meOptions } from '@/app/api/v1/me/route';

const BASE = 'http://localhost';

function req(path: string, raw: string | null, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (raw) headers.set('Authorization', `Bearer ${raw}`);
  return new Request(BASE + path, { ...init, headers });
}

function put(path: string, raw: string, body: string, sourceKey: string) {
  return putSubscription.handler(
    req(path, raw, { method: 'PUT', headers: { 'content-type': 'application/json' }, body }),
    { params: Promise.resolve({ sourceKey }) },
  );
}

describe('REST API v1 endpoints', () => {
  let drId: string;
  let tv2Id: string;
  let drItemId: string;
  let tv2ItemId: string;

  beforeEach(async () => {
    await runMigrations();
    await resetDb();
    await resetRateLimits();
    await db.insert(user).values({ id: 'user-1', name: 'Test User', email: 'test@example.test', role: 'user', locale: 'da' });
    const [dr, tv2] = await db
      .insert(sources)
      .values([
        { key: 'dr', name: 'DR', url: 'https://dr.dk', createdAt: new Date(Date.now() - 86_400_000) },
        { key: 'tv2', name: 'TV2', url: 'https://tv2.dk', createdAt: new Date(Date.now() - 86_400_000) },
      ])
      .returning();
    drId = dr!.id;
    tv2Id = tv2!.id;
    const rows = await db
      .insert(items)
      .values([
        { sourceId: drId, title: 'DR story', url: 'https://dr.dk/1', canonicalUrl: 'https://dr.dk/1', imageKey: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.webp', firstSeenAt: new Date('2026-12-20T10:00:00Z') },
        { sourceId: tv2Id, title: 'TV2 story', url: 'https://tv2.dk/1', canonicalUrl: 'https://tv2.dk/1', firstSeenAt: new Date('2026-12-20T11:00:00Z') },
      ])
      .returning();
    drItemId = rows[0]!.id;
    tv2ItemId = rows[1]!.id;
  });
  afterAll(async () => {
    await closeDb();
  });

  async function token(scopes: Scope[]) {
    return (await createApiToken('user-1', 'Test', scopes)).raw;
  }

  it('rejects a JSON null body with 400 invalid_input', async () => {
    const raw = await token(['write:subscriptions']);
    const res = await put('/api/v1/subscriptions/dr', raw, 'null', 'dr');
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: 'invalid_input' } });
  });

  it('rejects requests without a token or with a bad scope', async () => {
    const res = await getMe.handler(req('/api/v1/me', null));
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: { code: 'unauthorized' } });

    const limited = await token(['read:me']);
    const forbidden = await getItems.handler(req('/api/v1/items', limited));
    expect(forbidden.status).toBe(403);
    expect(await forbidden.json()).toMatchObject({ error: { code: 'insufficient_scope' } });
  });

  it('applies CORS headers to API routes and preflight for configured origins', async () => {
    process.env.CORS_ORIGINS = 'https://app.example';
    try {
      const raw = await token(['read:me']);
      const reqWithOrigin = (origin: string) =>
        new Request(`${BASE}/api/v1/me`, { headers: { Authorization: `Bearer ${raw}`, origin } });
      const allowed = await meRoute(reqWithOrigin('https://app.example'));
      expect(allowed.headers.get('access-control-allow-origin')).toBe('https://app.example');
      const pre = await meOptions(reqWithOrigin('https://app.example'));
      expect(pre.status).toBe(204);
      expect(pre.headers.get('access-control-allow-origin')).toBe('https://app.example');
      const denied = await meRoute(reqWithOrigin('https://evil.example'));
      expect(denied.headers.get('access-control-allow-origin')).toBeNull();
    } finally {
      delete process.env.CORS_ORIGINS;
    }
  });

  it('GET /me returns the caller profile', async () => {
    const raw = await token(['read:me']);
    const res = await getMe.handler(req('/api/v1/me', raw));
    expect(res.status).toBe(200);
    expect(res.headers.get('X-RateLimit-Limit')).toBe('60');
    expect(await res.json()).toEqual({ id: 'user-1', name: 'Test User', email: 'test@example.test', role: 'user', locale: 'da' });
  });

  it('GET /sources lists sources with a stale flag', async () => {
    const raw = await token(['read:sources']);
    const res = await getSources.handler(req('/api/v1/sources', raw));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { key: string; enabled: boolean; stale: boolean }[] };
    expect(body.data.map((s) => s.key).sort()).toEqual(['dr', 'tv2']);
    expect(body.data.every((s) => s.enabled && s.stale)).toBe(true);
  });

  it('PUT, GET and DELETE /subscriptions work with display modes', async () => {
    const raw = await token(['read:me', 'write:subscriptions']);
    const putRes = await put('/api/v1/subscriptions/dr', raw, JSON.stringify({ displayMode: 'teaser' }), 'dr');
    expect(putRes.status).toBe(200);
    expect(await putRes.json()).toEqual({ sourceKey: 'dr', displayMode: 'teaser', tags: [] });

    const keepRes = await put('/api/v1/subscriptions/dr', raw, JSON.stringify({}), 'dr');
    expect(await keepRes.json()).toEqual({ sourceKey: 'dr', displayMode: 'teaser', tags: [] });

    const listRes = await getSubscriptions.handler(req('/api/v1/subscriptions', raw));
    const list = (await listRes.json()) as { data: { sourceKey: string; sourceName: string; displayMode: string; createdAt: string }[] };
    expect(list.data).toEqual([
      expect.objectContaining({ sourceKey: 'dr', sourceName: 'DR', displayMode: 'teaser', tags: [] }),
    ]);
    expect(typeof list.data[0]!.createdAt).toBe('string');

    const del = await deleteSubscription.handler(req('/api/v1/subscriptions/dr', raw, { method: 'DELETE' }), {
      params: Promise.resolve({ sourceKey: 'dr' }),
    });
    expect(del.status).toBe(204);
    const after = (await (await getSubscriptions.handler(req('/api/v1/subscriptions', raw))).json()) as { data: unknown[] };
    expect(after.data).toEqual([]);
  });

  it('supports subscription tags and item tag/order filters', async () => {
    const raw = await token(['read:me', 'write:subscriptions', 'read:items']);
    const tagged = await put(
      '/api/v1/subscriptions/dr',
      raw,
      JSON.stringify({ displayMode: 'teaser', tags: ['Denmark', 'europe'] }),
      'dr',
    );
    expect(await tagged.json()).toEqual({
      sourceKey: 'dr',
      displayMode: 'teaser',
      tags: ['denmark', 'europe'],
    });
    const tv2 = await put('/api/v1/subscriptions/tv2', raw, JSON.stringify({ tags: ['weather'] }), 'tv2');
    expect(await tv2.json()).toEqual({ sourceKey: 'tv2', displayMode: 'teaser', tags: ['weather'] });

    const byTag = (await (await getItems.handler(req('/api/v1/items?tag=weather', raw))).json()) as {
      data: { id: string }[];
    };
    expect(byTag.data.map((i) => i.id)).toEqual([tv2ItemId]);

    const ascending = (await (await getItems.handler(req('/api/v1/items?order=asc', raw))).json()) as {
      data: { id: string }[];
    };
    expect(ascending.data.map((i) => i.id)).toEqual([drItemId, tv2ItemId]);
  });

  it('returns 404 for unknown source keys and malformed JSON', async () => {
    const raw = await token(['write:subscriptions']);
    const missing = await put('/api/v1/subscriptions/nope', raw, JSON.stringify({}), 'nope');
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ error: { code: 'not_found' } });

    const badJson = await put('/api/v1/subscriptions/dr', raw, '{not json', 'dr');
    expect(badJson.status).toBe(400);
    expect(await badJson.json()).toMatchObject({ error: { code: 'invalid_json' } });

    const del = await deleteSubscription.handler(req('/api/v1/subscriptions/nope', raw, { method: 'DELETE' }), {
      params: Promise.resolve({ sourceKey: 'nope' }),
    });
    expect(del.status).toBe(404);
  });

  it('GET /items returns only subscribed items with pagination and absolute image urls', async () => {
    const raw = await token(['read:items', 'write:subscriptions']);
    await put('/api/v1/subscriptions/dr', raw, JSON.stringify({ displayMode: 'headline' }), 'dr');

    const res = await getItems.handler(req('/api/v1/items', raw));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { id: string; title: string; imageUrl: string | null; sourceKey: string }[];
      page: { nextCursor: string | null; hasMore: boolean; total: number };
    };
    expect(body.data.map((i) => i.id)).toEqual([drItemId]);
    expect(body.data[0]!.imageUrl).toBe(`${process.env.APP_URL}/api/media/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.webp`);
    expect(body.page).toEqual({ nextCursor: null, hasMore: false, total: 1 });

    const unsubscribed = (await (await getItems.handler(req('/api/v1/items?source=tv2', raw))).json()) as { data: unknown[] };
    expect(unsubscribed.data).toEqual([]);
  });

  it('GET /items validates query parameters', async () => {
    const raw = await token(['read:items']);
    for (const query of ['limit=0', 'limit=101', 'since=not-a-date']) {
      const res = await getItems.handler(req(`/api/v1/items?${query}`, raw));
      expect(res.status, query).toBe(400);
      expect(await res.json()).toMatchObject({ error: { code: 'invalid_input' } });
    }
    const badCursor = await getItems.handler(req('/api/v1/items?cursor=garbage', raw));
    expect(badCursor.status).toBe(400);
    expect(await badCursor.json()).toMatchObject({ error: { code: 'invalid_cursor' } });
  });

  it('GET /items/:id returns only subscribed items', async () => {
    const raw = await token(['read:items', 'write:subscriptions']);
    await put('/api/v1/subscriptions/dr', raw, JSON.stringify({}), 'dr');
    const ok = await getItemById.handler(req(`/api/v1/items/${drItemId}`, raw), { params: Promise.resolve({ id: drItemId }) });
    expect(ok.status).toBe(200);
    expect((await ok.json()) as { id: string }).toMatchObject({ id: drItemId, sourceKey: 'dr' });

    const hidden = await getItemById.handler(req(`/api/v1/items/${tv2ItemId}`, raw), { params: Promise.resolve({ id: tv2ItemId }) });
    expect(hidden.status).toBe(404);
    expect(await hidden.json()).toMatchObject({ error: { code: 'not_found' } });
  });

  it('PUT /items/:id/state updates saved/read state and filters GET /items by ?saved and ?unread', async () => {
    const raw = await token(['read:items', 'write:subscriptions']);
    await put('/api/v1/subscriptions/dr', raw, JSON.stringify({}), 'dr');

    const saveRes = await putItemState.handler(
      req(`/api/v1/items/${drItemId}/state`, raw, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ saved: true, read: true }),
      }),
      { params: Promise.resolve({ id: drItemId }) },
    );
    expect(saveRes.status).toBe(200);
    expect(await saveRes.json()).toEqual({ itemId: drItemId, saved: true, read: true });

    const savedList = (await (await getItems.handler(req('/api/v1/items?saved=true', raw))).json()) as {
      data: { id: string; saved: boolean; read: boolean }[];
    };
    expect(savedList.data).toEqual([expect.objectContaining({ id: drItemId, saved: true, read: true })]);

    const unreadList = (await (await getItems.handler(req('/api/v1/items?unread=true', raw))).json()) as {
      data: unknown[];
    };
    expect(unreadList.data).toEqual([]);
  });

  it('POST /items/read marks subscribed items read and validates input and scope', async () => {
    const raw = await token(['read:items', 'write:subscriptions']);
    await put('/api/v1/subscriptions/dr', raw, JSON.stringify({}), 'dr');

    const res = await postItemsRead.handler(
      req('/api/v1/items/read', raw, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ itemIds: [drItemId, tv2ItemId] }),
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ count: 1 });

    const unreadList = (await (await getItems.handler(req('/api/v1/items?unread=true', raw))).json()) as {
      data: unknown[];
    };
    expect(unreadList.data).toEqual([]);

    const readOnly = await token(['read:items']);
    const forbidden = await postItemsRead.handler(
      req('/api/v1/items/read', readOnly, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ itemIds: [drItemId] }),
      }),
    );
    expect(forbidden.status).toBe(403);

    const invalid = await postItemsRead.handler(
      req('/api/v1/items/read', raw, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ itemIds: [] }),
      }),
    );
    expect(invalid.status).toBe(400);
  });

  it('rate limits the 61st request with 429 and rate limit headers', async () => {
    const raw = await token(['read:me']);
    for (let i = 0; i < 60; i++) {
      const res = await getMe.handler(req('/api/v1/me', raw));
      expect(res.status).toBe(200);
    }
    const res = await getMe.handler(req('/api/v1/me', raw));
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBeTruthy();
    expect(res.headers.get('X-RateLimit-Remaining')).toBe('0');
    expect(await res.json()).toMatchObject({ error: { code: 'rate_limited' } });
  });
});
